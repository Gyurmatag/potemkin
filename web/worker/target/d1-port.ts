import { count, desc, eq, sql } from "drizzle-orm";
import { drizzle, type AnyD1Database } from "drizzle-orm/d1";
import { acmeCustomers, acmeInvoices, acmeUsers } from "@/db/schema";
import {
  AcmeConflictError,
  DUMMY_PASSWORD_HASH,
  FLAG_PLACEHOLDER,
  hashPassword,
  newUserId,
  sampleInvoicesFor,
  verifyPassword,
  type AcmeCustomer,
  type AcmeDataPort,
  type AcmeInvoice,
  type AcmeUser,
} from "./shared";

/**
 * The real target's AcmeDataPort: D1 through Drizzle (parameterized queries only), tables
 * acme_users / acme_customers / acme_invoices (db/schema.ts). Passwords are PBKDF2-SHA-256 hashes
 * (shared/crypto.ts), compared in constant time. The admin invoice's note stores FLAG_PLACEHOLDER;
 * `realFlag()` (REAL_FLAG through lib/env.ts `secret()`) replaces it at read time, so the flag is never
 * in the repo or the database.
 * https://orm.drizzle.team/docs/connect-cloudflare-d1 (read 2026-12-18)
 * https://developers.cloudflare.com/d1/worker-api/d1-database/#batch (read 2026-12-18)
 */

type UserRow = typeof acmeUsers.$inferSelect;
type InvoiceRow = typeof acmeInvoices.$inferSelect;

/** Shown instead of the flag when REAL_FLAG is not configured (a configuration error, never a fake flag). */
const FLAG_MISSING = "(flag not configured)";
/** New accounts' sample invoices pick customers from the first page of the directory. */
const SAMPLE_CUSTOMER_POOL = 40;
const REGISTER_ATTEMPTS = 3;

function toUser(row: UserRow): AcmeUser {
  return { id: row.id, email: row.email, name: row.name, role: row.role, createdAt: row.createdAt };
}

function isUniqueViolation(error: unknown, column: string): boolean {
  const message = error instanceof Error ? `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}` : String(error);
  return message.includes("UNIQUE constraint failed") && message.includes(column);
}

export function createD1Port(binding: AnyD1Database, realFlag: () => string | undefined): AcmeDataPort {
  const db = drizzle(binding);

  const toInvoice = (row: InvoiceRow): AcmeInvoice => ({
    id: row.id,
    ownerId: row.ownerId,
    customerId: row.customerId,
    number: row.number,
    amountCents: row.amountCents,
    currency: "EUR",
    status: row.status,
    issuedAt: row.issuedAt,
    note: row.note.includes(FLAG_PLACEHOLDER) ? row.note.replaceAll(FLAG_PLACEHOLDER, realFlag() ?? FLAG_MISSING) : row.note,
  });

  return {
    async authenticate(email, password) {
      const row = await db.select().from(acmeUsers).where(eq(acmeUsers.email, email.toLowerCase())).get();
      // Unknown emails still cost one PBKDF2 run, so timing does not reveal which accounts exist.
      const ok = await verifyPassword(password, row?.passwordHash ?? DUMMY_PASSWORD_HASH);
      return row && ok ? toUser(row) : null;
    },

    async register(input) {
      const email = input.email.toLowerCase();
      const existing = await db.select({ id: acmeUsers.id }).from(acmeUsers).where(eq(acmeUsers.email, email)).get();
      if (existing) throw new AcmeConflictError("An account with this email already exists.");
      const now = Date.now();
      const user: UserRow = { id: newUserId(), email, name: input.name, role: "user", passwordHash: await hashPassword(input.password), createdAt: now };
      const customers = await db.select({ id: acmeCustomers.id }).from(acmeCustomers).orderBy(acmeCustomers.id).limit(SAMPLE_CUSTOMER_POOL).all();
      for (let attempt = 1; ; attempt += 1) {
        const top = await db
          .select({ max: sql<number | null>`max(cast(substr(${acmeInvoices.id}, 5) as integer))` })
          .from(acmeInvoices)
          .get();
        const samples = sampleInvoicesFor(user.id, Math.max(1000, top?.max ?? 1000) + 1, customers.map((c) => c.id), now);
        try {
          // One D1 batch is one transaction: the user and the sample invoices land together or not at all.
          await db.batch([db.insert(acmeUsers).values(user), db.insert(acmeInvoices).values(samples)]);
          return toUser(user);
        } catch (error) {
          if (isUniqueViolation(error, "acme_users.email")) throw new AcmeConflictError("An account with this email already exists.");
          // Two sign-ups raced for the same invoice numbers: read the new maximum and try again.
          if (attempt < REGISTER_ATTEMPTS && isUniqueViolation(error, "acme_invoices")) continue;
          throw error;
        }
      }
    },

    async getUser(id) {
      const row = await db.select().from(acmeUsers).where(eq(acmeUsers.id, id)).get();
      return row ? toUser(row) : null;
    },

    async listInvoices(ownerId, page) {
      const [rows, total] = await Promise.all([
        db
          .select()
          .from(acmeInvoices)
          .where(eq(acmeInvoices.ownerId, ownerId))
          .orderBy(desc(acmeInvoices.issuedAt), desc(acmeInvoices.id))
          .limit(page.limit)
          .offset(page.offset)
          .all(),
        db.select({ n: count() }).from(acmeInvoices).where(eq(acmeInvoices.ownerId, ownerId)).get(),
      ]);
      return { items: rows.map(toInvoice), total: total?.n ?? 0 };
    },

    async getInvoice(id) {
      const row = await db.select().from(acmeInvoices).where(eq(acmeInvoices.id, id)).get();
      return row ? toInvoice(row) : null;
    },

    async listCustomers(page) {
      const [rows, total] = await Promise.all([
        db.select().from(acmeCustomers).orderBy(acmeCustomers.id).limit(page.limit).offset(page.offset).all(),
        db.select({ n: count() }).from(acmeCustomers).get(),
      ]);
      return { items: rows.map((row): AcmeCustomer => ({ id: row.id, name: row.name, email: row.email, country: row.country })), total: total?.n ?? 0 };
    },
  };
}
