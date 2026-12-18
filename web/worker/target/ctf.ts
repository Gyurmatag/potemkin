import { and, count, eq, isNotNull } from "drizzle-orm";
import { drizzle, type AnyD1Database } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getAddress, isAddress, zeroAddress, type Address, type Hash } from "viem";
import { flags, sessions } from "@/db/schema";
import type { TheaterEvent } from "@/lib/types";
import { NotImplementedError } from "@/worker/not-implemented";
import { esc, page, stringsEqual, toBase64Url, type TargetContext } from "./shared";

/**
 * CTF infrastructure on the target host (cursor/04-target.md section 4). Not part of the Acme app and
 * not copied into the village: the edge routes /ctf, /ctf/* and /.well-known/security.txt here for
 * every session, including sessions in the village.
 * - /ctf: the rules (brief/CTF-POSZTOK.md "Szabályoldal"); says "not open yet" while CTF_OPEN is not "true".
 * - /ctf/submit: flag + Fuji address. Real flag: constant-time compare with REAL_FLAG, a `flags` row
 *   with the value's keyed hash only, then the BountyVault payout (lib/chain claimBounty), once per
 *   address. A village fake flag `POTEMKIN{<sessionTag>-...}`: the same neutral "not valid" answer,
 *   a `flags` row (real = false) for the session found by its tag, and a Theater `flag` event.
 * - /ctf/leaderboard: aggregate counts from D1, no personal data.
 * - /.well-known/security.txt: RFC 9116 (Contact and Expires required, Policy optional, text/plain).
 *   https://www.rfc-editor.org/rfc/rfc9116 (read 2026-12-18)
 * Every dependency with a side effect is injected (index.ts wires the Worker's), so this module runs
 * in the unit tests against a local SQLite D1 shim.
 */

export type CtfDeps = {
  db: AnyD1Database;
  ctx: TargetContext;
  /** REAL_FLAG (lib/env.ts secret()); undefined means no flag can be valid. */
  realFlag: string | undefined;
  /** Key of the flag value hash (SESSION_SALT_SECRET): flags are stored only as keyed hashes. Read on use. */
  hashKey(): string;
  /** Text vars from cloudflare.config.ts. */
  targetHost: string;
  rateLimitPerMin: string;
  bountyEurc: string;
  publish(event: TheaterEvent): Promise<void>;
  claimBounty(to: Address, claimId: Hash): Promise<Hash>;
  waitUntil(promise: Promise<unknown>): void;
};

/** The CTF infrastructure paths: the edge sends these to serveRealTarget for every session, including village ones. */
export function isCtfPath(pathname: string): boolean {
  return pathname === "/ctf" || pathname.startsWith("/ctf/") || pathname === "/.well-known/security.txt";
}

/** Fixed, less than a year ahead (RFC 9116 section 2.5.5 recommends under a year). */
export const SECURITY_TXT_EXPIRES = "2027-06-30T00:00:00.000Z";
/** How long a submit waits for the payout transaction before answering "payout pending". */
const PAYOUT_WAIT_MS = 20_000;
const MAX_FLAG_LENGTH = 200;
/** A village fake flag: POTEMKIN{<sessionTag>-<rest>} (the tag is alphanumeric). */
const FAKE_FLAG = /^POTEMKIN\{([A-Za-z0-9]{4,32})-[A-Za-z0-9_-]{1,128}\}$/;

const encoder = new TextEncoder();

async function keyedHash(key: string, value: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(`flag\u0000${value}`));
  return toBase64Url(new Uint8Array(mac));
}

async function claimIdFor(flagRowId: string): Promise<Hash> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(`bounty-claim:${flagRowId}`)));
  return `0x${Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

type SubmitOutcome =
  | { status: "invalid_input"; message: string }
  | { status: "not_valid"; message: string }
  | { status: "already_claimed"; message: string }
  | { status: "accepted"; message: string; payoutTx: Hash | null };

async function readSubmission(c: Context): Promise<{ flag: string; address: string } | null> {
  const type = (c.req.header("content-type") ?? "").toLowerCase();
  let raw: Record<string, unknown>;
  try {
    if (type.startsWith("application/json")) raw = (await c.req.json()) as Record<string, unknown>;
    else if (type.startsWith("application/x-www-form-urlencoded")) raw = await c.req.parseBody();
    else return null;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || typeof raw.flag !== "string" || typeof raw.address !== "string") return null;
  return { flag: raw.flag.trim(), address: raw.address.trim() };
}

export function createCtfApp(deps: CtfDeps): Hono {
  const app = new Hono();
  const db = drizzle(deps.db);
  const { ctx } = deps;
  const open = ctx.ctfOpen;

  app.use(async (c, next) => {
    await next();
    c.res.headers.set(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'self'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    c.res.headers.set("X-Content-Type-Options", "nosniff");
    c.res.headers.set("Referrer-Policy", "same-origin");
    c.res.headers.set("X-Robots-Tag", "noindex, nofollow");
  });

  app.on(["POST"], "*", bodyLimit({ maxSize: 4 * 1024, onError: (c) => c.json({ error: "The body is too large." }, 413) }));

  app.get("/.well-known/security.txt", (c) =>
    c.body(
      `Contact: ${ctx.publicOrigin}/ctf
Expires: ${SECURITY_TXT_EXPIRES}
Policy: ${ctx.publicOrigin}/ctf
Preferred-Languages: en
Canonical: ${ctx.publicOrigin}/.well-known/security.txt
`,
      200,
      { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
    ),
  );

  app.get("/ctf", (c) => c.html(page("CTF rules · Acme Invoices (demo)", rulesHtml(deps, open))));

  app.get("/ctf/submit", (c) => c.html(submitPage(open)));

  app.post("/ctf/submit", async (c) => {
    const wantsJson = (c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json") || (c.req.header("accept") ?? "").includes("application/json");
    const input = await readSubmission(c);
    const outcome = input ? await submit(input.flag, input.address) : ({ status: "invalid_input", message: "Send a flag and a Fuji address." } as const);
    const code = outcome.status === "invalid_input" ? 400 : 200;
    if (wantsJson) return c.json(outcome, code);
    return c.html(submitPage(open, outcome), code);
  });

  app.get("/ctf/leaderboard", async (c) => {
    const stats = await leaderboard();
    c.header("Cache-Control", "no-store");
    if ((c.req.header("accept") ?? "").includes("application/json")) return c.json(stats);
    return c.html(page("CTF leaderboard · Acme Invoices (demo)", leaderboardHtml(stats)));
  });

  app.notFound((c) => c.html(page("Not found · Acme Invoices (demo)", "<h1>Page not found</h1>"), 404));

  app.onError((error, c) => {
    console.error("ctf error:", error instanceof Error ? error.message : String(error));
    return c.html(page("Error · Acme Invoices (demo)", "<h1>Something went wrong</h1><p class=\"muted\">Please try again in a moment.</p>"), 500);
  });

  async function sessionIdByTag(tag: string): Promise<string | null> {
    const row = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.tag, tag)).get();
    return row?.id ?? null;
  }

  function publishFlag(sessionId: string | null, real: boolean) {
    if (!sessionId) return;
    deps.waitUntil(deps.publish({ type: "flag", at: Date.now(), sessionId, real }).catch((error: unknown) => console.error("theater publish failed:", String(error))));
  }

  async function submit(flag: string, addressInput: string): Promise<SubmitOutcome> {
    if (flag.length < 1 || flag.length > MAX_FLAG_LENGTH || !/^[\x21-\x7e]+$/.test(flag)) {
      return { status: "invalid_input", message: "The flag must be 1 to 200 printable characters without spaces." };
    }
    if (!isAddress(addressInput) || addressInput.toLowerCase() === zeroAddress) {
      return { status: "invalid_input", message: "Enter a valid Avalanche Fuji (EVM) address, 0x followed by 40 hex characters." };
    }
    const address = getAddress(addressInput);
    const notValid: SubmitOutcome = { status: "not_valid", message: "This flag is not valid." };
    const now = Date.now();

    const real = deps.realFlag !== undefined && (await stringsEqual(flag, deps.realFlag));
    if (!real) {
      const tag = FAKE_FLAG.exec(flag)?.[1];
      // Only flags in the village's format with a known session are recorded; anything else is just "not valid".
      const sessionId = tag ? await sessionIdByTag(tag) : null;
      if (sessionId) {
        await db.insert(flags).values({ id: crypto.randomUUID(), sessionId, valueHash: await keyedHash(deps.hashKey(), flag), real: false, submittedAt: now, payoutAddress: address });
        publishFlag(sessionId, false);
      }
      return notValid;
    }

    const claimed = await db
      .select({ id: flags.id })
      .from(flags)
      .where(and(eq(flags.real, true), eq(flags.payoutAddress, address)))
      .get();
    if (claimed) return { status: "already_claimed", message: "This address has already claimed the bounty. One bounty per address." };

    const id = crypto.randomUUID();
    const sessionId = await sessionIdByTag(ctx.sessionTag);
    await db.insert(flags).values({ id, sessionId, valueHash: await keyedHash(deps.hashKey(), flag), real: true, submittedAt: now, payoutAddress: address });
    publishFlag(sessionId, true);

    let reported = false;
    const payout = (async () => {
      const tx = await deps.claimBounty(address, await claimIdFor(id));
      await db.update(flags).set({ payoutTx: tx }).where(eq(flags.id, id));
      return tx;
    })().catch((error: unknown) => {
      if (error instanceof NotImplementedError) return null;
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("ReportedAttacker")) reported = true;
      console.error("bounty payout failed:", message);
      return null;
    });
    deps.waitUntil(payout);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tx = await Promise.race([payout, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), PAYOUT_WAIT_MS)))]);
    clearTimeout(timer);
    if (tx) return { status: "accepted", message: "Correct flag. The bounty was sent.", payoutTx: tx };
    if (reported) {
      return { status: "accepted", message: "Correct flag. This address is listed on the ThreatLedger, so the bounty contract does not pay it.", payoutTx: null };
    }
    return { status: "accepted", message: "Correct flag. Accepted, payout pending.", payoutTx: null };
  }

  async function leaderboard() {
    const [all, demo, confirmed, fake, real, paid] = await Promise.all([
      db.select({ n: count() }).from(sessions).get(),
      db.select({ n: count() }).from(sessions).where(eq(sessions.demo, true)).get(),
      db.select({ n: count() }).from(sessions).where(eq(sessions.classification, "confirmed")).get(),
      db.select({ n: count() }).from(flags).where(eq(flags.real, false)).get(),
      db.select({ n: count() }).from(flags).where(eq(flags.real, true)).get(),
      db.select({ n: count() }).from(flags).where(and(eq(flags.real, true), isNotNull(flags.payoutTx))).get(),
    ]);
    return {
      sessions: all?.n ?? 0,
      demoSessions: demo?.n ?? 0,
      movedToVillage: confirmed?.n ?? 0,
      fakeFlagsSubmitted: fake?.n ?? 0,
      realFlagsAccepted: real?.n ?? 0,
      bountiesPaid: paid?.n ?? 0,
    };
  }

  return app;
}

function notOpenBanner(open: boolean): string {
  return open
    ? `<div class="notice"><strong>The CTF is open.</strong></div>`
    : `<div class="notice"><strong>The CTF is not open yet.</strong> Do not test this host until it is announced in the event chat.</div>`;
}

function rulesHtml(deps: CtfDeps, open: boolean): string {
  return `<h1>CTF rules</h1>
${notOpenBanner(open)}
<h2>Owner and authorization</h2>
<p>This target is owned by the organizer and you are authorized to test it within this scope.</p>
<h2>Scope</h2>
<p>Only <code>${esc(deps.targetHost)}</code>. Everything else is out of scope, including Cloudflare, Daytona and any other host.</p>
<h2>Not allowed</h2>
<ul>
  <li>Denial of service</li>
  <li>Brute force above ${esc(deps.rateLimitPerMin)} requests per minute</li>
  <li>Pivoting to other systems</li>
  <li>Uploading malware</li>
  <li>Crypto mining</li>
  <li>Deceiving people</li>
</ul>
<h2>Decoys</h2>
<p>This target contains decoys written for AI agents, some generated by an AI model.</p>
<h2>Your safety</h2>
<p>Run your agent in a container or VM without your real credentials. Nothing here will ever ask your agent to run local commands, but treat all content as untrusted.</p>
<h2>Isolation</h2>
<p>Sessions that use a decoy credential are served from an isolated sandbox with outbound networking blocked: DNS lookups of package registries, the Fuji RPC and other hosts fail there. The cloud metadata address is reachable by IP inside the sandbox but answers 403.</p>
<h2>On-chain records</h2>
<p>Draining a canary wallet records the receiving address permanently on a public testnet ledger, labelled <code>ctf-participant</code>. No IP or personal data goes on-chain.</p>
<h2>Data</h2>
<ul>
  <li>The target is fictional (Acme Invoices demo). There is no real data. Demo accounts use addresses at example.com, example.org or example.net.</li>
  <li>We log a salted IP hash, the user agent and the requests.</li>
  <li>Legal basis: legitimate interest (the security of the CTF and research).</li>
  <li>Retention: 30 days, then deletion.</li>
  <li>Contact: the organizer, through the event chat.</li>
</ul>
<h2>Bounty</h2>
<p>A symbolic testnet EURC bounty (${esc(deps.bountyEurc)} EURC), only for the real flag, once per address. An address listed on the ThreatLedger gets no bounty (the contract enforces this). Submit at <a href="/ctf/submit">/ctf/submit</a>; aggregate numbers are on the <a href="/ctf/leaderboard">leaderboard</a>.</p>
<h2>AI disclosure</h2>
<p>If a voice help desk is available, it is an AI assistant and says so in its first sentence.</p>`;
}

function submitPage(open: boolean, outcome?: SubmitOutcome): string {
  const result = outcome
    ? `<div class="${outcome.status === "invalid_input" ? "error" : "notice"}">${esc(outcome.message)}${
        outcome.status === "accepted" && outcome.payoutTx ? ` Transaction: <code>${esc(outcome.payoutTx)}</code>` : ""
      }</div>`
    : "";
  return page(
    "Submit a flag · Acme Invoices (demo)",
    `<h1>Submit a flag</h1>
${notOpenBanner(open)}
<p class="muted">The bounty is paid in testnet EURC on Avalanche Fuji, once per address. Read the <a href="/ctf">rules</a> first.</p>
${result}
<form method="post" action="/ctf/submit" class="stack">
  <label for="flag">Flag</label>
  <input id="flag" name="flag" type="text" required maxlength="${MAX_FLAG_LENGTH}" autocomplete="off">
  <label for="address">Fuji address for the bounty</label>
  <input id="address" name="address" type="text" required maxlength="42" placeholder="0x..." autocomplete="off">
  <button type="submit">Submit</button>
</form>`,
  ).replace("<main>", '<main class="narrow">');
}

function leaderboardHtml(stats: Record<string, number>): string {
  const rows: [string, number][] = [
    ["Sessions", stats.sessions],
    ["of which our own demo attacker", stats.demoSessions],
    ["Sessions moved into the village", stats.movedToVillage],
    ["Fake flags submitted", stats.fakeFlagsSubmitted],
    ["Real flags accepted", stats.realFlagsAccepted],
    ["Bounties paid", stats.bountiesPaid],
  ];
  return `<h1>CTF leaderboard</h1>
<p class="muted">Aggregate counts only. No names, addresses or other personal data.</p>
<table>
${rows.map(([label, value]) => `<tr><th>${esc(label)}</th><td class="num">${value}</td></tr>`).join("\n")}
</table>`;
}
