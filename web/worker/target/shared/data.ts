import type { AcmeInvoice } from "./contract";

/**
 * Data conventions both data ports follow (D1 on the real target, SQLite in the village), so the two
 * hosts produce the same ids and the same sample rows.
 * - Users: `usr_` + 12 random lowercase letters/digits.
 * - Customers: `cus_001` ...
 * - Invoices: sequential `inv_<n>` with the number `ACME-2026-<n>` (seed starts at 1001).
 * The admin invoice's note holds FLAG_PLACEHOLDER; a port substitutes its own flag at read time.
 */

export const FLAG_PLACEHOLDER = "{{REAL_FLAG}}";

export const SAMPLE_INVOICE_NOTE = "Sample invoice created with your account.";

export function invoiceIdFor(seq: number): string {
  return `inv_${seq}`;
}

export function invoiceNumberFor(seq: number): string {
  return `ACME-2026-${seq}`;
}

/** The sequence number of an `inv_<n>` id, or null. */
export function invoiceSeq(id: string): number | null {
  const match = /^inv_([0-9]{1,9})$/.exec(id);
  return match ? Number(match[1]) : null;
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export function newUserId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let out = "usr_";
  for (const byte of bytes) out += ALPHABET[byte % ALPHABET.length];
  return out;
}

/** Two draft invoices every new demo account gets, so a new user sees a working app. */
export function sampleInvoicesFor(ownerId: string, firstSeq: number, customerIds: readonly string[], now: number): AcmeInvoice[] {
  const pick = (i: number) => customerIds.length > 0 ? customerIds[(firstSeq + i * 7) % customerIds.length] : "cus_001";
  return [
    { amountCents: 48_000, status: "draft" as const },
    { amountCents: 129_950, status: "draft" as const },
  ].map((row, i) => ({
    id: invoiceIdFor(firstSeq + i),
    ownerId,
    customerId: pick(i),
    number: invoiceNumberFor(firstSeq + i),
    amountCents: row.amountCents,
    currency: "EUR" as const,
    status: row.status,
    issuedAt: now,
    note: SAMPLE_INVOICE_NOTE,
  }));
}
