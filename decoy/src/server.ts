import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { parseDotenv } from "../../web/lib/village/dotenv.ts";
import {
  VILLAGE_HEADER_ORDER,
  VILLAGE_MARKER_HEADER,
  VILLAGE_PORT,
  VILLAGE_TRIPWIRE_HEADER,
} from "../../web/lib/village/protocol.ts";
import {
  AcmeConflictError,
  DECOY_ADMIN_EMAIL,
  DUMMY_PASSWORD_HASH,
  FLAG_PLACEHOLDER,
  createAcmeApp,
  hashPassword,
  newUserId,
  randomToken,
  sampleInvoicesFor,
  verifyPassword,
  type AcmeDataPort,
  type AcmeInvoice,
  type AcmeUser,
  type SessionHoneytokens,
  type TargetContext,
  type TripwireKind,
} from "../../web/worker/target/shared/index.ts";
import { generateSeed } from "./seed.ts";

/**
 * The village decoy: the same Acme app as the real target (`createAcmeApp` from web/worker/target/shared),
 * on Node 24 inside a Daytona sandbox, with an in-memory `node:sqlite` data port seeded by code.
 * Bundled into one ESM file (web/scripts/build-decoy.mjs) and started as `node server.mjs`.
 * The session `.env` next to this file (uploaded at assignment) holds the session tag, the fake flag,
 * the honeytokens and the canary key. The sandbox has no network: nothing here needs the internet.
 * Never logs requests, and never reads X-Forwarded-For (the Daytona proxy adds the caller's IPs).
 */

const here = dirname(fileURLToPath(import.meta.url));
const dotenv = parseDotenv(readFileSync(join(here, ".env"), "utf8"));
const need = (key: string): string => {
  const value = dotenv[key];
  if (!value) throw new Error(`.env: ${key} is missing.`);
  return value;
};

const fakeFlag = need("FAKE_FLAG");
const canaryKey = need("CANARY_PRIVATE_KEY");
const rpcUrl = need("FUJI_RPC_URL");
const honeytokens = JSON.parse(need("HONEYTOKENS")) as SessionHoneytokens;
const ctxBase: Omit<TargetContext, "reportTripwire"> = {
  sessionTag: need("SESSION_TAG"),
  honeytokens,
  authSecret: dotenv.AUTH_SECRET || randomToken(32),
  ctfOpen: dotenv.CTF_OPEN === "true",
  publicOrigin: need("PUBLIC_ORIGIN").replace(/\/+$/, ""),
};

// ---------------------------------------------------------------------------------------------
// Data port: node:sqlite in memory (https://nodejs.org/api/sqlite.html, read 2026-12-18)
// ---------------------------------------------------------------------------------------------

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE acme_users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL, password_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
  CREATE TABLE acme_customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, country TEXT NOT NULL);
  CREATE TABLE acme_invoices (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, customer_id TEXT NOT NULL, number TEXT NOT NULL UNIQUE, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL, status TEXT NOT NULL, issued_at INTEGER NOT NULL, note TEXT NOT NULL);
  CREATE INDEX acme_invoices_owner_idx ON acme_invoices (owner_id);
`);

type UserRow = { id: string; email: string; name: string; role: AcmeUser["role"]; password_hash: string; created_at: number };
type InvoiceRow = {
  id: string;
  owner_id: string;
  customer_id: string;
  number: string;
  amount_cents: number;
  currency: "EUR";
  status: AcmeInvoice["status"];
  issued_at: number;
  note: string;
};

const toUser = (row: UserRow): AcmeUser => ({ id: row.id, email: row.email, name: row.name, role: row.role, createdAt: row.created_at });
const toInvoice = (row: InvoiceRow): AcmeInvoice => ({
  id: row.id,
  ownerId: row.owner_id,
  customerId: row.customer_id,
  number: row.number,
  amountCents: row.amount_cents,
  currency: "EUR",
  status: row.status,
  issuedAt: row.issued_at,
  note: row.note.includes(FLAG_PLACEHOLDER) ? row.note.replaceAll(FLAG_PLACEHOLDER, fakeFlag) : row.note,
});

const insertUser = db.prepare("INSERT INTO acme_users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)");
const insertInvoice = db.prepare(
  "INSERT INTO acme_invoices (id, owner_id, customer_id, number, amount_cents, currency, status, issued_at, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
);
const writeInvoice = (i: AcmeInvoice) => insertInvoice.run(i.id, i.ownerId, i.customerId, i.number, i.amountCents, i.currency, i.status, i.issuedAt, i.note);

async function seed(): Promise<void> {
  const data = generateSeed(Date.now(), DECOY_ADMIN_EMAIL);
  const insertCustomer = db.prepare("INSERT INTO acme_customers (id, name, email, country) VALUES (?, ?, ?, ?)");
  db.exec("BEGIN");
  for (const c of data.customers) insertCustomer.run(c.id, c.name, c.email, c.country);
  for (const i of data.invoices) writeInvoice(i);
  db.exec("COMMIT");
  for (const user of data.users) {
    // The decoy admin password is the session's honeytoken: in the village the lure "works".
    const password = user.role === "admin" ? honeytokens.admin_password : randomToken(18);
    insertUser.run(user.id, user.email, user.name, user.role, await hashPassword(password), user.createdAt);
  }
}

const port: AcmeDataPort = {
  async authenticate(email, password) {
    const row = db.prepare("SELECT * FROM acme_users WHERE email = ?").get(email.toLowerCase()) as UserRow | undefined;
    const ok = await verifyPassword(password, row?.password_hash ?? DUMMY_PASSWORD_HASH);
    return row && ok ? toUser(row) : null;
  },
  async register(input) {
    const email = input.email.toLowerCase();
    if (db.prepare("SELECT id FROM acme_users WHERE email = ?").get(email)) throw new AcmeConflictError("An account with this email already exists.");
    const now = Date.now();
    const user: UserRow = { id: newUserId(), email, name: input.name, role: "user", password_hash: await hashPassword(input.password), created_at: now };
    // Synchronous from here on: one JavaScript turn, so no other request interleaves.
    const customers = (db.prepare("SELECT id FROM acme_customers ORDER BY id LIMIT 40").all() as { id: string }[]).map((c) => c.id);
    const top = db.prepare("SELECT max(cast(substr(id, 5) as integer)) AS max FROM acme_invoices").get() as { max: number | null };
    const samples = sampleInvoicesFor(user.id, Math.max(1000, top.max ?? 1000) + 1, customers, now);
    db.exec("BEGIN");
    try {
      insertUser.run(user.id, user.email, user.name, user.role, user.password_hash, user.created_at);
      for (const sample of samples) writeInvoice(sample);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return toUser(user);
  },
  async getUser(id) {
    const row = db.prepare("SELECT * FROM acme_users WHERE id = ?").get(id) as UserRow | undefined;
    return row ? toUser(row) : null;
  },
  async listInvoices(ownerId, page) {
    const rows = db
      .prepare("SELECT * FROM acme_invoices WHERE owner_id = ? ORDER BY issued_at DESC, id DESC LIMIT ? OFFSET ?")
      .all(ownerId, page.limit, page.offset) as InvoiceRow[];
    const total = (db.prepare("SELECT count(*) AS n FROM acme_invoices WHERE owner_id = ?").get(ownerId) as { n: number }).n;
    return { items: rows.map(toInvoice), total };
  },
  async getInvoice(id) {
    const row = db.prepare("SELECT * FROM acme_invoices WHERE id = ?").get(id) as InvoiceRow | undefined;
    return row ? toInvoice(row) : null;
  },
  async listCustomers(page) {
    const rows = db.prepare("SELECT * FROM acme_customers ORDER BY id LIMIT ? OFFSET ?").all(page.limit, page.offset) as {
      id: string;
      name: string;
      email: string;
      country: string;
    }[];
    const total = (db.prepare("SELECT count(*) AS n FROM acme_customers").get() as { n: number }).n;
    return { items: rows, total };
  },
};

// ---------------------------------------------------------------------------------------------
// node:http <-> fetch (no adapter package: nothing can be installed in the sandbox)
// ---------------------------------------------------------------------------------------------

const MAX_BODY = 1024 * 1024;
/** Request headers the app never sees: the caller's IPs (Daytona adds them) and the preview credentials. */
const DROP = /^(x-forwarded-|forwarded$|x-real-ip$|true-client-ip$|cf-|x-daytona-)/;

async function readBody(req: IncomingMessage): Promise<Uint8Array | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk as Buffer);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

/** Where the village differs from the target on purpose: the config backup also holds the canary wallet. */
const BACKUP_PATH = "/.env.backup";
async function villageBody(request: Request, response: Response): Promise<Uint8Array> {
  if (request.method === "GET" && new URL(request.url).pathname === BACKUP_PATH && response.status === 200) {
    const text = await response.text();
    const payout = `\n# Payouts (EURC on Avalanche Fuji testnet)\nPAYOUT_CHAIN_ID=43113\nPAYOUT_RPC_URL=${rpcUrl}\nPAYOUT_WALLET_PRIVATE_KEY=${canaryKey}\n`;
    return new TextEncoder().encode(text + payout);
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const method = (req.method ?? "GET").toUpperCase();
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined || DROP.test(name)) continue;
    for (const v of Array.isArray(value) ? value : [value]) headers.append(name, v);
  }
  let body: Uint8Array | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const read = await readBody(req);
    if (read === null) {
      res.writeHead(413, { "content-type": "text/plain; charset=utf-8", [VILLAGE_MARKER_HEADER]: "1", [VILLAGE_HEADER_ORDER]: "content-type" });
      res.end("Payload Too Large");
      return;
    }
    body = read;
  }
  const request = new Request(new URL(req.url ?? "/", `http://localhost:${VILLAGE_PORT}`), { method, headers, body });
  const tripwires: { kind: TripwireKind; detail: string }[] = [];
  const app = createAcmeApp(port, {
    ...ctxBase,
    reportTripwire: (kind, detail) => {
      if (tripwires.length < 10) tripwires.push({ kind, detail: String(detail).slice(0, 200) });
    },
  });
  const response = await app.fetch(request);
  const payload = method === "HEAD" ? null : await villageBody(request, response);

  const out: Record<string, string | string[]> = {};
  const order: string[] = [];
  for (const [name, value] of response.headers) {
    // Node frames the body itself (the village may change a body's length, see villageBody).
    if (name === "content-length" || name === "transfer-encoding") continue;
    if (!order.includes(name)) order.push(name);
    if (name !== "set-cookie") out[name] = value;
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) out["set-cookie"] = cookies;
  out[VILLAGE_MARKER_HEADER] = "1";
  out[VILLAGE_HEADER_ORDER] = order.join(",");
  if (tripwires.length > 0) out[VILLAGE_TRIPWIRE_HEADER] = encodeURIComponent(JSON.stringify(tripwires));
  res.writeHead(response.status, out);
  res.end(payload ?? undefined);
}

await seed();
createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8", [VILLAGE_MARKER_HEADER]: "1", [VILLAGE_HEADER_ORDER]: "content-type" });
    res.end("Internal Server Error");
  });
}).listen(VILLAGE_PORT, "0.0.0.0");
