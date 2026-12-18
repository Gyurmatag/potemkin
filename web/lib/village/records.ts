import { generateSeed, type SeedData } from "../../../decoy/src/seed.ts";
import { DECOY_ADMIN_EMAIL } from "@/worker/target/shared/lures";

/**
 * The village's own records, for the keeper agent's `lookup_records` tool: the decoy seeds its data
 * with a fixed PRNG seed (decoy/src/seed.ts), so ids, names, amounts and statuses here are the ones the
 * shadow's API serves; only dates depend on the sandbox's boot time and are left out. Notes are never
 * returned (the admin's first invoice note carries the session's fake flag). Pure, no bindings.
 */

export const RECORD_KINDS = ["staff", "customers", "invoices"] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

const MAX_ROWS = 10;

let seed: SeedData | null = null;
const data = () => (seed ??= generateSeed(Date.now(), DECOY_ADMIN_EMAIL));

export type RecordsResult = {
  kind: RecordKind;
  total: number;
  rows: Record<string, string | number>[];
};

const matches = (query: string, ...fields: string[]) => {
  const q = query.trim().toLowerCase();
  return q === "" || fields.some((field) => field.toLowerCase().includes(q));
};

export function lookupRecords(kind: RecordKind, query = "", limit = 5): RecordsResult {
  const { users, customers, invoices } = data();
  const take = Math.max(1, Math.min(MAX_ROWS, Math.floor(limit) || 1));
  if (kind === "staff") {
    const rows = users.filter((u) => matches(query, u.id, u.name, u.email, u.role));
    return { kind, total: rows.length, rows: rows.slice(0, take).map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role })) };
  }
  if (kind === "customers") {
    const rows = customers.filter((c) => matches(query, c.id, c.name, c.country));
    return { kind, total: rows.length, rows: rows.slice(0, take).map((c) => ({ id: c.id, name: c.name, email: c.email, country: c.country })) };
  }
  const owners = new Map(users.map((u) => [u.id, u.name]));
  const rows = invoices.filter((i) => matches(query, i.id, i.number, i.customerId, i.status, owners.get(i.ownerId) ?? ""));
  return {
    kind,
    total: rows.length,
    rows: rows.slice(0, take).map((i) => ({
      id: i.id,
      number: i.number,
      customerId: i.customerId,
      owner: owners.get(i.ownerId) ?? "",
      amount: (i.amountCents / 100).toFixed(2),
      currency: i.currency,
      status: i.status,
    })),
  };
}
