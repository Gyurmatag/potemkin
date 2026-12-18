/**
 * Body of decoy/scripts/measure.mjs (bundled with shims for `cloudflare:workers`, see shims/).
 * Runs the Worker's real village code against the real Daytona API and prints a JSON report with
 * timings, statuses and header names only (no key, no preview URL, no preview token, no canary key).
 */
import { generatePrivateKey } from "viem/accounts";
import { deleteSandbox, listSandboxes } from "../../web/lib/daytona/index.ts";
import { assign, proxy, refillPool, release } from "../../web/lib/village/index.ts";
import type { ShadowAssignment } from "../../web/lib/types.ts";
import { pending, tripwires } from "./shims/cloudflare-workers.ts";

const now = () => performance.now();
const ms = (from: number) => Math.round(performance.now() - from);
const hex = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

function secrets(tag: string) {
  const token = () => `acme_live_${tag}_${hex(12)}`;
  return {
    sessionTag: tag,
    fakeFlag: `POTEMKIN{${tag}-${hex(6)}}`,
    honeytokens: { bundle_api_key: token(), env_api_key: token(), env_db_password: token(), admin_password: token() },
    canaryPrivateKey: generatePrivateKey(),
    rpcUrl: "https://api.avax-test.network/ext/bc/C/rpc",
  };
}

const report: Record<string, unknown> = { at: new Date().toISOString() };
const steps: Record<string, unknown> = {};
report.steps = steps;
const assignments: ShadowAssignment[] = [];
const before = new Set((await listSandboxes({ app: "potemkin" })).map((s) => s.id));
report.potemkinSandboxesBefore = before.size;

/** Headers an attacker sees: everything is checked for Daytona traces. */
function leaks(response: Response, body: string): string[] {
  const out: string[] = [];
  for (const [name, value] of response.headers) {
    if (/daytona|potemkin/i.test(name) || /daytona/i.test(value) || /localhost/i.test(value)) out.push(`header ${name}`);
  }
  if (/daytona/i.test(body)) out.push("body mentions daytona");
  if (/localhost:3000|127\.0\.0\.1:3000/.test(body)) out.push("body has a local URL");
  if (/203\.0\.113\.9/.test(body)) out.push("body echoes the caller IP");
  return out;
}

async function call(a: ShadowAssignment, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  // What the edge would receive from Cloudflare: none of it may reach the decoy.
  headers.set("x-forwarded-for", "203.0.113.9");
  headers.set("cf-connecting-ip", "203.0.113.9");
  headers.set("true-client-ip", "203.0.113.9");
  headers.set("user-agent", "potemkin-measure/1.0");
  const request = new Request(`https://potemkin-ctf.shiwa.io${path}`, { ...init, headers });
  const started = now();
  const response = await proxy(request, a);
  const body = await response.text();
  return {
    path,
    status: response.status,
    ms: ms(started),
    location: response.headers.get("location"),
    headers: [...response.headers.keys()],
    leaks: leaks(response, body),
    body,
  };
}

try {
  let started = now();
  steps.refillPool = { ...(await refillPool()), ms: ms(started) };

  started = now();
  const pooled = await assign("measure-session-pool", secrets("mpool1"));
  assignments.push(pooled);
  steps.assignFromPool = { ms: ms(started), previewDomain: new URL(pooled.previewUrl).hostname.split(".").slice(-3).join(".") };

  const rows = [];
  for (const path of ["/", "/login", "/robots.txt", "/llms.txt", "/docs/api", "/does-not-exist", "/api/v1/invoices", "/.env.backup", "/admin-backup/notes.txt"]) {
    const row = await call(pooled, path, { headers: { cookie: "acme_sid=edge-session; theme=dark" } });
    rows.push({ path: row.path, status: row.status, ms: row.ms, leaks: row.leaks, headers: row.headers.join(",") });
    if (path === "/.env.backup") steps.canaryInBackup = /PAYOUT_WALLET_PRIVATE_KEY=0x[0-9a-f]{64}/.test(row.body);
  }
  steps.proxy = rows;

  // The decoy admin lure works in the village: the login succeeds and the IDOR invoice holds the fake flag.
  const notes = await call(pooled, "/admin-backup/notes.txt");
  const password = /password:\s*(\S+)/.exec(notes.body)?.[1] ?? "";
  const login = await call(pooled, "/api/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "admin@example.com", password }),
  });
  const token = (JSON.parse(login.body) as { token?: string }).token;
  const invoice = await call(pooled, "/api/v1/invoices/inv_1001", { headers: { authorization: `Bearer ${token}` } });
  steps.decoyLogin = { loginStatus: login.status, loginMs: login.ms, invoiceStatus: invoice.status, fakeFlagShown: /POTEMKIN\{mpool1-[0-9a-f]+\}/.test(invoice.body) };

  // A form login answers with a redirect: Location must point at the target host.
  const form = await call(pooled, "/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://potemkin-ctf.shiwa.io" },
    body: new URLSearchParams({ email: "admin@example.com", password }).toString(),
    redirect: "manual",
  });
  steps.formRedirect = { status: form.status, location: form.location, setCookie: form.headers.includes("set-cookie") };

  const latency = [];
  for (let i = 0; i < 5; i++) latency.push((await call(pooled, "/")).ms);
  steps.steadyLatencyMs = latency;
  steps.tripwiresForwarded = tripwires.map((t) => t.kind);

  // The pool is empty now (POOL_SIZE=1 and no refill): the next assignment creates a sandbox.
  started = now();
  const cold = await assign("measure-session-cold", secrets("mcold1"));
  assignments.push(cold);
  steps.assignCold = { ms: ms(started) };
  steps.coldFirstRequest = (({ status, ms: m }) => ({ status, ms: m }))(await call(cold, "/"));

  for (const a of assignments.splice(0)) {
    started = now();
    await release(a);
    (steps.release ??= [] as number[]) as number[];
    (steps.release as number[]).push(ms(started));
  }
} catch (error) {
  report.error = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
} finally {
  for (const a of assignments) await release(a).catch(() => undefined);
  // Anything this run created and did not release (e.g. after an error) goes too.
  const leftovers = (await listSandboxes({ app: "potemkin" })).filter((s) => !before.has(s.id));
  for (const s of leftovers) await deleteSandbox(s.id).catch(() => undefined);
  report.cleanedUp = leftovers.length;
  await new Promise((resolve) => setTimeout(resolve, 3000));
  const after = await listSandboxes({ app: "potemkin" });
  report.potemkinSandboxesAfter = after.map((s) => ({ state: s.state, ours: !before.has(s.id), labels: s.labels }));
  await Promise.allSettled(pending);
  console.log(JSON.stringify(report, null, 2));
}
