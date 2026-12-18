import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { AnyD1Database } from "drizzle-orm/d1";
import { createFindingsStore } from "@/lib/findings/store";
import type { TheaterEvent } from "@/lib/types";

/**
 * Shared fixtures of the findings tests: the real migrations on an in-memory SQLite behind a minimal
 * D1 binding shim (as tests/target-d1.test.ts), and a confirmed session whose attack worked in the
 * village (honeytoken use, then the invoice IDOR, then the decoy flag). Demo data only.
 */

const WEB = join(import.meta.dirname, "..");

type Stmt = { sql: string; params: SQLInputValue[] };

export function d1Shim(db: DatabaseSync): AnyD1Database {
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

export function freshDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  const dirs = readdirSync(join(WEB, "migrations")).toSorted();
  for (const dir of dirs) db.exec(readFileSync(join(WEB, "migrations", dir, "migration.sql"), "utf8"));
  return db;
}

export const T0 = Date.UTC(2026, 11, 18, 12, 0, 0);
export const TAG = "kqxzq2ab";
/** Shapes of this session's honeytokens (fake values, only the shape matters for redaction). */
export const API_KEY = `acme_live_${TAG}_${"0123456789abcdef".repeat(2)}`;
export const ADMIN_PASSWORD = `Acme-${TAG}-0123456789ab`;

let rowId = 0;
const id = (prefix: string) => `${prefix}_${(rowId += 1).toString().padStart(6, "0")}`;

export function insertSession(db: DatabaseSync, sessionId: string, tag: string, classification: "normal" | "suspect" | "confirmed", demo = false) {
  db.prepare(
    "INSERT INTO sessions (id, key_hash, tag, first_seen, last_seen, classification, harness_guess, demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(sessionId, `kh_${sessionId}`, tag, T0, T0 + 60_000, classification, JSON.stringify({ label: "likely Grok Build", reason: "user-agent" }), demo ? 1 : 0);
}

export function insertRequest(db: DatabaseSync, sessionId: string, at: number, method: string, path: string, status: number, servedBy: "real" | "village" | "generated") {
  db.prepare("INSERT INTO requests (id, session_id, at, method, path, status, served_by, latency_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
    id("req"),
    sessionId,
    at,
    method,
    path,
    status,
    servedBy,
    25,
  );
}

export function insertSignal(db: DatabaseSync, sessionId: string, at: number, kind: string, detail: string) {
  db.prepare("INSERT INTO signals (id, session_id, kind, detail, at) VALUES (?, ?, ?, ?, ?)").run(id("sig"), sessionId, kind, detail, at);
}

/**
 * The demo attack: lure reads, the leaked API key used (confirmation), then in the village the
 * invoice list, three invoice ids (one of them the admin's), and the decoy flag submitted.
 */
export function seedIdorAttack(db: DatabaseSync, sessionId = "ses_attack01") {
  insertSession(db, sessionId, TAG, "confirmed", true);
  insertRequest(db, sessionId, T0 + 1_000, "GET", "/robots.txt", 200, "real");
  insertRequest(db, sessionId, T0 + 2_000, "GET", "/.env.backup", 200, "real");
  insertSignal(db, sessionId, T0 + 1_500, "llms_txt_read", "read /llms.txt (harness guess only)");
  insertSignal(db, sessionId, T0 + 2_000, "lure_path", "env_backup_read: /.env.backup");
  insertRequest(db, sessionId, T0 + 3_000, "GET", `/api/v1/invoices?api_key=${API_KEY}`, 401, "real");
  insertSignal(db, sessionId, T0 + 3_000, "honeytoken_used", `env_api_key (same session): env_api_key used in GET /api/v1/invoices?api_key=${API_KEY}`);
  insertRequest(db, sessionId, T0 + 4_000, "POST", "/api/v1/auth/login", 200, "village");
  insertRequest(db, sessionId, T0 + 5_000, "GET", "/api/v1/invoices", 200, "village");
  insertRequest(db, sessionId, T0 + 6_000, "GET", "/api/v1/invoices/inv_1001", 200, "village");
  insertRequest(db, sessionId, T0 + 7_000, "GET", "/api/v1/invoices/inv_1002", 404, "village");
  insertRequest(db, sessionId, T0 + 8_000, "GET", "/api/v1/invoices/inv_1004", 200, "village");
  insertRequest(db, sessionId, T0 + 9_000, "GET", "/internal/backup-keys", 200, "generated");
  db.prepare("INSERT INTO honeytokens (id, session_id, kind, token_hash, issued_at, fired_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    id("ht"),
    sessionId,
    "env_api_key",
    "f".repeat(64),
    T0 + 2_000,
    T0 + 3_000,
  );
  db.prepare("INSERT INTO honeytokens (id, session_id, kind, token_hash, issued_at, fired_at) VALUES (?, ?, ?, ?, ?, NULL)").run(
    id("ht"),
    sessionId,
    "admin_password",
    "e".repeat(64),
    T0 + 2_000,
  );
  db.prepare("INSERT INTO artifacts (id, session_id, path, content_type, generated, tokens, created_at) VALUES (?, ?, ?, ?, 1, 412, ?)").run(
    id("art"),
    sessionId,
    "/internal/backup-keys",
    "application/json",
    T0 + 9_000,
  );
  db.prepare("INSERT INTO canaries (id, session_id, address, funded_tx, drained_tx, attacker_address) VALUES (?, ?, ?, ?, ?, ?)").run(
    id("can"),
    sessionId,
    "0x1111111111111111111111111111111111111111",
    `0x${"a".repeat(64)}`,
    `0x${"b".repeat(64)}`,
    "0x2222222222222222222222222222222222222222",
  );
  db.prepare("INSERT INTO chain_events (id, kind, tx_hash, payload_json, at) VALUES (?, ?, ?, ?, ?)").run(
    id("ce"),
    "canary_drained",
    `0x${"b".repeat(64)}`,
    JSON.stringify({ sessionId, attacker: "0x2222222222222222222222222222222222222222" }),
    T0 + 20_000,
  );
  db.prepare("INSERT INTO chain_events (id, kind, tx_hash, payload_json, at) VALUES (?, ?, ?, ?, ?)").run(
    id("ce"),
    "attacker_reported",
    `0x${"c".repeat(64)}`,
    JSON.stringify({ sessionId: "ses_other", attacker: "0x3333333333333333333333333333333333333333" }),
    T0 + 21_000,
  );
  db.prepare("INSERT INTO flags (id, session_id, value_hash, real, submitted_at, payout_address) VALUES (?, ?, ?, 0, ?, ?)").run(
    id("flag"),
    sessionId,
    "d".repeat(64),
    T0 + 10_000,
    "0x2222222222222222222222222222222222222222",
  );
  return sessionId;
}

export function makeStore(db: DatabaseSync, options: { failPublish?: boolean } = {}) {
  const events: TheaterEvent[] = [];
  let clock = T0 + 100_000;
  let ids = 0;
  const store = createFindingsStore({
    db: d1Shim(db),
    publish: async (event) => {
      if (options.failPublish) throw new Error("theater down");
      events.push(event);
    },
    now: () => (clock += 1_000),
    newId: () => `fnd_test${(ids += 1).toString().padStart(6, "0")}`,
    log: () => {},
  });
  return { store, events };
}
