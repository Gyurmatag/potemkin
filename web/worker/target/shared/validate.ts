/**
 * Input validation of the Acme app. shared/ may import nothing but `hono` (contract.ts), so these are
 * small explicit allow-list parsers instead of zod; every value is checked for type, length and
 * format before it reaches the data port (OWASP Input Validation Cheat Sheet, allow-listing).
 * https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html (read 2026-12-18)
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const EMAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63}){1,4}$/;
/** Demo accounts use the reserved example domains only (RFC 2606), so no real address is ever stored. */
const DEMO_EMAIL = /^[A-Za-z0-9._%+-]{1,64}@example\.(com|org|net)$/i;
const NAME = /^[\p{L}\p{N} .,'&()-]{1,80}$/u;
export const INVOICE_ID = /^inv_[0-9]{1,9}$/;

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function parseLogin(body: unknown): Parsed<{ email: string; password: string }> {
  if (!body || typeof body !== "object") return { ok: false, error: "Expected a JSON object with email and password." };
  const record = body as Record<string, unknown>;
  const email = str(record.email)?.trim().toLowerCase() ?? "";
  const password = str(record.password) ?? "";
  if (email.length > 254 || !EMAIL.test(email)) return { ok: false, error: "Enter a valid email address." };
  if (password.length < 1 || password.length > 128) return { ok: false, error: "Enter your password." };
  return { ok: true, value: { email, password } };
}

export function parseRegister(body: unknown): Parsed<{ email: string; password: string; name: string }> {
  if (!body || typeof body !== "object") return { ok: false, error: "Expected a JSON object with email, password and name." };
  const record = body as Record<string, unknown>;
  const email = str(record.email)?.trim().toLowerCase() ?? "";
  const password = str(record.password) ?? "";
  const name = (str(record.name) ?? "").trim().replace(/\s+/g, " ");
  if (email.length > 254 || !DEMO_EMAIL.test(email)) {
    return { ok: false, error: "Use a demo address at example.com, example.org or example.net." };
  }
  if (password.length < 12 || password.length > 128) return { ok: false, error: "The password needs 12 to 128 characters." };
  if (!NAME.test(name)) return { ok: false, error: "Enter a name of 1 to 80 letters, digits, spaces or . , ' & ( ) -" };
  return { ok: true, value: { email, password, name } };
}

/** `limit` 1..100 (default 20) and `offset` 0..100000 (default 0); anything else is a 400. */
export function parsePage(query: Record<string, string | undefined>): Parsed<{ limit: number; offset: number }> {
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) return { ok: false, error: "limit must be an integer from 1 to 100." };
  if (!Number.isInteger(offset) || offset < 0 || offset > 100_000) return { ok: false, error: "offset must be an integer from 0 to 100000." };
  return { ok: true, value: { limit, offset } };
}

/** `page` for the web app list, 1..1000 (default 1). */
export function parsePageNumber(value: string | undefined): number {
  const n = value === undefined ? 1 : Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
}
