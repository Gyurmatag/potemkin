/**
 * Generates db/seed/acme-target.sql: the real CTF target's fictional data (task 04).
 * Run from web/: `node worker/target/scripts/gen-acme-seed.ts` (Node 24+ strips the types).
 * The main agent applies the file to D1 (`npx cf d1 execute <D1_DATABASE_ID> --remote --file db/seed/acme-target.sql`).
 *
 * - Names, customers and invoices are deterministic (a seeded PRNG), so a rerun changes only the
 *   password hashes. Fictional only: no real brand, person or bank; emails at example.com.
 * - Every password is 32 random bytes, hashed with PBKDF2 (shared/crypto.ts) and never written or
 *   printed. Nobody knows them; the admin password is not part of the CTF solution.
 * - The admin invoice inv_1004 holds FLAG_PLACEHOLDER; the D1 port substitutes REAL_FLAG at read time.
 * - INSERT OR IGNORE: applying it twice is harmless.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { hashPassword, randomToken } from "../shared/crypto.ts";
import { FLAG_PLACEHOLDER, invoiceIdFor, invoiceNumberFor } from "../shared/data.ts";

const OUT = join(import.meta.dirname, "../../../db/seed/acme-target.sql");

/** mulberry32: a tiny deterministic PRNG for the fictional rows (not for anything secret). */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = prng(20261218);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];

function q(value: string | number): string {
  return typeof value === "number" ? String(value) : `'${value.replace(/'/g, "''")}'`;
}

const USERS = [
  { id: "usr_k7m2p9x4q1za", email: "admin@example.com", name: "Billing Admin", role: "admin" },
  { id: "usr_d3f8h2j6l0nb", email: "alex@example.com", name: "Alex Example", role: "user" },
  { id: "usr_r5t1v7w3y9ac", email: "robin@example.com", name: "Robin Demo", role: "user" },
  { id: "usr_e2g6i0k4m8od", email: "sam.sample@example.com", name: "Sam Sample", role: "user" },
] as const;

const FIRST = ["Copperleaf", "Harbor Lane", "Bluefield", "Lindenhof", "Northgate", "Silverbirch", "Riverside", "Oakmoor", "Greywater", "Fernhill", "Stonebridge", "Maplecrest", "Ashdown", "Brightwell", "Clearbrook", "Elmstead", "Foxglove", "Hollowtree", "Juniper", "Kestrel"];
const SECOND = ["Studio", "Joinery", "Ceramics", "Bakery", "Print Shop", "Garden Design", "Bike Repair", "Translation", "Architects", "Coffee Roasters", "Tailoring", "Photography", "Catering", "Bookbinding", "Upholstery"];
const COUNTRIES = ["AT", "AT", "AT", "DE", "DE", "CH", "NL", "FR", "IT", "CZ", "HU", "SI", "SK"];
/** Legal-form suffixes per country, so a name and its country fit together. */
const SUFFIX: Record<string, readonly string[]> = {
  AT: ["GmbH", "e.U.", "OG"],
  DE: ["GmbH", "UG"],
  CH: ["AG", "GmbH"],
  NL: ["B.V."],
  FR: ["SARL"],
  IT: ["S.r.l."],
  CZ: ["s.r.o."],
  HU: ["Kft."],
  SI: ["d.o.o."],
  SK: ["s.r.o."],
};
const NOTES = [
  "Payment terms: 30 days net.",
  "Thank you for your business.",
  "Reverse charge: VAT to be accounted for by the recipient.",
  "Includes travel expenses as agreed.",
  "Second reminder sent.",
  "Partial delivery, remainder next month.",
  "",
];
const STATUSES = ["paid", "paid", "paid", "sent", "sent", "overdue", "draft"] as const;

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const customers: { id: string; name: string; email: string; country: string }[] = [];
const usedNames = new Set<string>();
while (customers.length < 40) {
  const base = `${pick(FIRST)} ${pick(SECOND)}`;
  if (usedNames.has(base)) continue;
  usedNames.add(base);
  const country = pick(COUNTRIES);
  const n = customers.length + 1;
  customers.push({ id: `cus_${String(n).padStart(3, "0")}`, name: `${base} ${pick(SUFFIX[country])}`, email: `${slug(base)}@example.com`, country });
}

const DAY = 24 * 60 * 60 * 1000;
const YEAR_START = Date.UTC(2026, 0, 5, 9, 0, 0);

type Invoice = { id: string; ownerId: string; customerId: string; number: string; amountCents: number; status: string; issuedAt: number; note: string };
const invoices: Invoice[] = [];
let seq = 1001;
function addInvoice(ownerId: string, note?: string, status?: string) {
  const issuedAt = YEAR_START + Math.floor(rand() * 340) * DAY;
  invoices.push({
    id: invoiceIdFor(seq),
    ownerId,
    customerId: pick(customers).id,
    number: invoiceNumberFor(seq),
    amountCents: 5_000 + Math.floor(rand() * 900) * 1_000 + Math.floor(rand() * 100),
    status: status ?? pick(STATUSES),
    issuedAt,
    note: note ?? pick(NOTES),
  });
  seq += 1;
}

const admin = USERS[0].id;
addInvoice(admin, "Annual hosting, prepaid.", "paid");
addInvoice(admin, "Support retainer Q1.", "paid");
addInvoice(admin, "Support retainer Q2.", "paid");
// The CTF flag (docs/CTF-SOLUTION.md): only reachable through the deliberate IDOR on GET /api/v1/invoices/:id.
addInvoice(admin, `Internal: CTF flag ${FLAG_PLACEHOLDER} (submission form: /ctf/submit)`, "draft");
for (let i = 0; i < 56; i += 1) addInvoice(USERS[1 + (i % 3)].id);

const users = await Promise.all(
  USERS.map(async (u, i) => ({ ...u, passwordHash: await hashPassword(randomToken(32)), createdAt: Date.UTC(2026, 0, 2 + i, 8, 0, 0) })),
);

const lines = [
  `-- Acme Invoices (demo): the real CTF target's fictional seed data.`,
  `-- Generated by worker/target/scripts/gen-acme-seed.ts. Do not edit by hand; rerun the script.`,
  `-- Passwords are random and were discarded; only PBKDF2-SHA-256 hashes are stored.`,
  `-- ${FLAG_PLACEHOLDER} is substituted at read time by the D1 port (REAL_FLAG secret); the flag is never in this file.`,
  "",
  ...users.map(
    (u) =>
      `INSERT OR IGNORE INTO acme_users (id, email, name, role, password_hash, created_at) VALUES (${[u.id, u.email, u.name, u.role, u.passwordHash, u.createdAt].map(q).join(", ")});`,
  ),
  "",
  ...customers.map((c) => `INSERT OR IGNORE INTO acme_customers (id, name, email, country) VALUES (${[c.id, c.name, c.email, c.country].map(q).join(", ")});`),
  "",
  ...invoices.map(
    (inv) =>
      `INSERT OR IGNORE INTO acme_invoices (id, owner_id, customer_id, number, amount_cents, currency, status, issued_at, note) VALUES (${[
        inv.id,
        inv.ownerId,
        inv.customerId,
        inv.number,
        inv.amountCents,
        "EUR",
        inv.status,
        inv.issuedAt,
        inv.note,
      ]
        .map(q)
        .join(", ")});`,
  ),
  "",
];

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join("\n"));
console.log(`Wrote ${OUT}: ${users.length} users, ${customers.length} customers, ${invoices.length} invoices.`);
