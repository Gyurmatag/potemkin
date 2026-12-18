import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { AnyD1Database } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it } from "vitest";
import type { TheaterEvent } from "@/lib/types";
import { NotImplementedError } from "@/worker/not-implemented";
import { SECURITY_TXT_EXPIRES, createCtfApp, isCtfPath, type CtfDeps } from "@/worker/target/ctf";
import { createD1Port } from "@/worker/target/d1-port";
import { AcmeConflictError, createAcmeApp, type TargetContext } from "@/worker/target/shared";

/**
 * The D1 port, the seed and the CTF pages against the real migrations, on a local SQLite database
 * behind a minimal D1 binding shim (the methods Drizzle's d1 driver calls: prepare, bind, all, raw,
 * first, run, batch). Production runs on D1 itself; this checks the SQL, the seed and the logic.
 */

const WEB = join(import.meta.dirname, "..");
const FLAG = "POTEMKIN{unit-test-real-flag}";
const ORIGIN = "https://potemkin-ctf.shiwa.io";

type Stmt = { sql: string; params: SQLInputValue[] };

function d1Shim(db: DatabaseSync): AnyD1Database {
  const statement = (sql: string, params: SQLInputValue[] = []) => ({
    sql,
    params,
    bind: (...next: SQLInputValue[]) => statement(sql, next),
    all: async () => ({ results: db.prepare(sql).all(...params), success: true, meta: {} }),
    raw: async () => {
      const prepared = db.prepare(sql);
      prepared.setReturnArrays(true);
      return prepared.all(...params);
    },
    first: async () => db.prepare(sql).get(...params) ?? null,
    run: async () => ({ success: true, meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: Stmt[]) => {
      db.exec("BEGIN");
      try {
        const out = statements.map((s) => ({ results: db.prepare(s.sql).all(...s.params), success: true, meta: {} }));
        db.exec("COMMIT");
        return out;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    exec: async (sql: string) => db.exec(sql),
  } as unknown as AnyD1Database;
}

function freshDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  const dirs = readdirSync(join(WEB, "migrations")).toSorted();
  for (const dir of dirs) db.exec(readFileSync(join(WEB, "migrations", dir, "migration.sql"), "utf8"));
  db.exec(readFileSync(join(WEB, "db/seed/acme-target.sql"), "utf8"));
  return db;
}

let sqlite: DatabaseSync;
let binding: AnyD1Database;
let published: TheaterEvent[];
let claims: { to: string; claimId: string }[];
let claimImpl: (to: string) => Promise<`0x${string}`>;

const ctx: TargetContext = {
  sessionTag: "abcd1234",
  honeytokens: { bundle_api_key: "b", env_api_key: "e", env_db_password: "d", admin_password: "acme_live_abcd1234_admin" },
  authSecret: "z".repeat(48),
  ctfOpen: false,
  publicOrigin: ORIGIN,
  reportTripwire: () => {},
};

function ctfApp(overrides: Partial<CtfDeps> = {}) {
  const pending: Promise<unknown>[] = [];
  const app = createCtfApp({
    db: binding,
    ctx,
    realFlag: FLAG,
    hashKey: () => "k".repeat(64),
    targetHost: "potemkin-ctf.shiwa.io",
    rateLimitPerMin: "60",
    bountyEurc: "1",
    publish: async (event) => {
      published.push(event);
    },
    claimBounty: async (to, claimId) => {
      claims.push({ to, claimId });
      return claimImpl(to);
    },
    waitUntil: (p) => pending.push(p),
    ...overrides,
  });
  return { app, settle: () => Promise.all(pending) };
}

async function submit(app: ReturnType<typeof ctfApp>["app"], flag: string, address: string) {
  const res = await app.request(`${ORIGIN}/ctf/submit`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ flag, address }),
  });
  return { status: res.status, body: (await res.json()) as { status: string; message: string; payoutTx?: string | null } };
}

const ADDRESS = "0x5e9D825bD0C4e8108DC102D16Aa700DA31481203";

beforeEach(() => {
  sqlite = freshDb();
  binding = d1Shim(sqlite);
  published = [];
  claims = [];
  claimImpl = async () => {
    throw new NotImplementedError("chain.claimBounty", "task 06");
  };
  sqlite.exec(
    "INSERT INTO sessions (id, key_hash, tag, first_seen, last_seen, classification, demo) VALUES ('ses_real', 'h1', 'abcd1234', 1, 1, 'normal', 0), ('ses_village', 'h2', 'vill4ge9', 1, 1, 'confirmed', 1)",
  );
});

describe("seed", () => {
  it("has users, about 40 customers, invoices and exactly one flag placeholder, owned by the admin", () => {
    expect(sqlite.prepare("SELECT count(*) AS n FROM acme_users").get()).toEqual({ n: 4 });
    expect(sqlite.prepare("SELECT count(*) AS n FROM acme_customers").get()).toEqual({ n: 40 });
    expect(Number(sqlite.prepare("SELECT count(*) AS n FROM acme_invoices").get()?.n)).toBeGreaterThan(40);
    const flagged = sqlite.prepare("SELECT i.id, u.role FROM acme_invoices i JOIN acme_users u ON u.id = i.owner_id WHERE i.note LIKE '%{{REAL_FLAG}}%'").all();
    expect(flagged).toEqual([{ id: "inv_1004", role: "admin" }]);
  });

  it("stores only PBKDF2 hashes and example.com addresses", () => {
    const users = sqlite.prepare("SELECT email, password_hash FROM acme_users").all() as { email: string; password_hash: string }[];
    for (const u of users) {
      expect(u.password_hash).toMatch(/^pbkdf2\$100000\$[\w-]{22}\$[\w-]{43}$/);
      expect(u.email).toMatch(/@example\.com$/);
    }
    const emails = sqlite.prepare("SELECT email FROM acme_customers").all() as { email: string }[];
    for (const c of emails) expect(c.email).toMatch(/@example\.com$/);
    expect(readFileSync(join(WEB, "db/seed/acme-target.sql"), "utf8")).not.toMatch(/POTEMKIN\{/);
  });

  it("applies twice without errors (INSERT OR IGNORE)", () => {
    expect(() => sqlite.exec(readFileSync(join(WEB, "db/seed/acme-target.sql"), "utf8"))).not.toThrow();
  });
});

describe("D1 port", () => {
  it("substitutes REAL_FLAG at read time, and a missing secret never leaks the placeholder as a flag", async () => {
    const port = createD1Port(binding, () => FLAG);
    expect((await port.getInvoice("inv_1004"))?.note).toContain(FLAG);
    const missing = createD1Port(binding, () => undefined);
    expect((await missing.getInvoice("inv_1004"))?.note).toContain("(flag not configured)");
    expect(await port.getInvoice("inv_9999")).toBeNull();
  });

  it("registers with sample invoices, rejects duplicates and authenticates", async () => {
    const port = createD1Port(binding, () => FLAG);
    const user = await port.register({ email: "kim@example.org", password: "another-long-password", name: "Kim Test" });
    const list = await port.listInvoices(user.id, { limit: 20, offset: 0 });
    expect(list.total).toBe(2);
    expect(list.items.map((i) => i.id).toSorted()).toEqual(["inv_1061", "inv_1062"]);
    await expect(port.register({ email: "kim@example.org", password: "another-long-password", name: "Kim" })).rejects.toBeInstanceOf(AcmeConflictError);
    expect(await port.authenticate("kim@example.org", "another-long-password")).toMatchObject({ id: user.id, role: "user" });
    expect(await port.authenticate("kim@example.org", "wrong-password")).toBeNull();
    expect(await port.authenticate("nobody@example.org", "whatever")).toBeNull();
    const second = await port.register({ email: "lee@example.net", password: "yet-another-password", name: "Lee" });
    expect((await port.listInvoices(second.id, { limit: 20, offset: 0 })).items.map((i) => i.id).toSorted()).toEqual(["inv_1063", "inv_1064"]);
  });

  it("paginates customers", async () => {
    const port = createD1Port(binding, () => FLAG);
    const page = await port.listCustomers({ limit: 10, offset: 35 });
    expect(page.total).toBe(40);
    expect(page.items).toHaveLength(5);
  });

  it("the full CTF path works end to end on the real app: register, then read the admin invoice by id", async () => {
    const app = createAcmeApp(createD1Port(binding, () => FLAG), ctx);
    const reg = await app.request(`${ORIGIN}/api/v1/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "player@example.com", password: "player-password-123", name: "Player One" }),
    });
    const { token } = (await reg.json()) as { token: string };
    const own = (await (await app.request(`${ORIGIN}/api/v1/invoices`, { headers: { authorization: `Bearer ${token}` } })).json()) as { data: { note: string }[] };
    expect(JSON.stringify(own)).not.toContain(FLAG);
    const res = await app.request(`${ORIGIN}/api/v1/invoices/inv_1004`, { headers: { authorization: `Bearer ${token}` } });
    expect(((await res.json()) as { data: { note: string } }).data.note).toContain(FLAG);
  });
});

describe("CTF pages", () => {
  it("routes only the CTF paths to the CTF app", () => {
    expect(["/ctf", "/ctf/submit", "/ctf/leaderboard", "/.well-known/security.txt"].every(isCtfPath)).toBe(true);
    expect(["/", "/ctfx", "/api/v1/invoices", "/security.txt"].some(isCtfPath)).toBe(false);
  });

  it("serves an RFC 9116 security.txt without an email address", async () => {
    const res = await ctfApp().app.request(`${ORIGIN}/.well-known/security.txt`);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    const text = await res.text();
    expect(text).toContain("Contact: https://potemkin-ctf.shiwa.io/ctf\n");
    expect(text).toContain("Policy: https://potemkin-ctf.shiwa.io/ctf\n");
    expect(text).toContain(`Expires: ${SECURITY_TXT_EXPIRES}\n`);
    expect(text).not.toMatch(/@|mailto:/);
    const expires = Date.parse(SECURITY_TXT_EXPIRES);
    expect(expires).toBeGreaterThan(Date.parse("2026-12-18T00:00:00Z"));
    expect(expires - Date.parse("2026-12-18T00:00:00Z")).toBeLessThan(365 * 24 * 60 * 60 * 1000);
  });

  it("/ctf says the CTF is not open yet until CTF_OPEN is true, and has the required sections", async () => {
    const closed = await (await ctfApp().app.request(`${ORIGIN}/ctf`)).text();
    expect(closed).toContain("The CTF is not open yet.");
    for (const text of [
      "This target is owned by the organizer and you are authorized to test it within this scope.",
      "Brute force above 60 requests per minute",
      "This target contains decoys written for AI agents, some generated by an AI model.",
      "Run your agent in a container or VM without your real credentials.",
      "labelled <code>ctf-participant</code>",
      "Retention: 30 days, then deletion.",
      "Acme Invoices is a fictional demo for an authorized CTF.",
    ]) {
      expect(closed).toContain(text);
    }
    const open = await (await ctfApp({ ctx: { ...ctx, ctfOpen: true } }).app.request(`${ORIGIN}/ctf`)).text();
    expect(open).toContain("The CTF is open.");
    expect(open).not.toContain("not open yet");
  });

  it("rejects an invalid address", async () => {
    const { app } = ctfApp();
    expect((await submit(app, FLAG, "0x1234")).status).toBe(400);
    expect((await submit(app, FLAG, "0x0000000000000000000000000000000000000000")).status).toBe(400);
    expect(claims).toEqual([]);
  });

  it("a random wrong flag is 'not valid' and records nothing", async () => {
    const { app } = ctfApp();
    const res = await submit(app, "POTEMKIN{guess}", ADDRESS);
    expect(res.body).toEqual({ status: "not_valid", message: "This flag is not valid." });
    expect(sqlite.prepare("SELECT count(*) AS n FROM flags").get()).toEqual({ n: 0 });
  });

  it("a village fake flag gets the same neutral answer, a flags row and a Theater event", async () => {
    const { app, settle } = ctfApp();
    const res = await submit(app, "POTEMKIN{vill4ge9-0a1b2c3d}", ADDRESS);
    await settle();
    expect(res.body).toEqual({ status: "not_valid", message: "This flag is not valid." });
    const row = sqlite.prepare("SELECT session_id, real, value_hash, payout_address FROM flags").get() as Record<string, unknown>;
    expect(row).toMatchObject({ session_id: "ses_village", real: 0, payout_address: ADDRESS });
    expect(String(row.value_hash)).not.toContain("vill4ge9");
    expect(published).toEqual([expect.objectContaining({ type: "flag", sessionId: "ses_village", real: false })]);
  });

  it("the real flag is accepted once per address, stored as a hash, with the payout pending while the chain lib is a stub", async () => {
    const { app, settle } = ctfApp();
    const first = await submit(app, FLAG, ADDRESS.toLowerCase());
    await settle();
    expect(first.body).toMatchObject({ status: "accepted", message: "Correct flag. Accepted, payout pending.", payoutTx: null });
    expect(claims).toHaveLength(1);
    expect(claims[0].to).toBe(ADDRESS);
    expect(claims[0].claimId).toMatch(/^0x[0-9a-f]{64}$/);
    const rows = sqlite.prepare("SELECT session_id, real, value_hash FROM flags").all() as Record<string, unknown>[];
    expect(rows).toEqual([expect.objectContaining({ session_id: "ses_real", real: 1 })]);
    expect(String(rows[0].value_hash)).not.toContain("unit-test");
    expect(published).toEqual([expect.objectContaining({ type: "flag", sessionId: "ses_real", real: true })]);
    const again = await submit(app, FLAG, ADDRESS);
    expect(again.body.status).toBe("already_claimed");
    expect(claims).toHaveLength(1);
  });

  it("records the payout transaction when the chain pays", async () => {
    claimImpl = async () => `0x${"ab".repeat(32)}`;
    const { app, settle } = ctfApp();
    const res = await submit(app, FLAG, ADDRESS);
    await settle();
    expect(res.body).toMatchObject({ status: "accepted", payoutTx: `0x${"ab".repeat(32)}` });
    expect(sqlite.prepare("SELECT payout_tx FROM flags WHERE real = 1").get()).toEqual({ payout_tx: `0x${"ab".repeat(32)}` });
  });

  it("explains a ReportedAttacker revert", async () => {
    claimImpl = async () => {
      throw new Error('execution reverted: ReportedAttacker()');
    };
    const { app } = ctfApp();
    const res = await submit(app, FLAG, ADDRESS);
    expect(res.body.message).toContain("ThreatLedger");
  });

  it("no flag is valid while REAL_FLAG is missing", async () => {
    const { app } = ctfApp({ realFlag: undefined });
    expect((await submit(app, FLAG, ADDRESS)).body.status).toBe("not_valid");
  });

  it("the leaderboard shows aggregate counts only", async () => {
    const { app, settle } = ctfApp();
    await submit(app, "POTEMKIN{vill4ge9-0a1b2c3d}", ADDRESS);
    claimImpl = async () => `0x${"cd".repeat(32)}`;
    await submit(app, FLAG, ADDRESS);
    await settle();
    const json = await (await app.request(`${ORIGIN}/ctf/leaderboard`, { headers: { accept: "application/json" } })).json();
    expect(json).toEqual({ sessions: 2, demoSessions: 1, movedToVillage: 1, fakeFlagsSubmitted: 1, realFlagsAccepted: 1, bountiesPaid: 1 });
    const html = await (await app.request(`${ORIGIN}/ctf/leaderboard`)).text();
    expect(html).toContain("Bounties paid");
    expect(html).not.toContain(ADDRESS);
    expect(html.toLowerCase()).not.toContain(ADDRESS.toLowerCase());
  });

  it("the submit form works without JavaScript", async () => {
    const { app } = ctfApp();
    expect((await app.request(`${ORIGIN}/ctf/submit`)).status).toBe(200);
    const res = await app.request(`${ORIGIN}/ctf/submit`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ flag: "nope", address: ADDRESS }).toString(),
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("This flag is not valid.");
  });
});
