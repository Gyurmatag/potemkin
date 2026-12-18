/**
 * Public surface of the shared Acme app, for both hosts: the real target on Workers
 * (worker/target/index.ts, D1 port) and the village on Node 24 (decoy/, node:sqlite port).
 * Everything here uses Web standard APIs and `hono` only (rules in contract.ts).
 */
export { createAcmeApp, SESSION_COOKIE } from "./app";
export * from "./contract";
export {
  DUMMY_PASSWORD_HASH,
  PBKDF2_ITERATIONS,
  TOKEN_TTL_MS,
  hashPassword,
  randomToken,
  signToken,
  stringsEqual,
  toBase64Url,
  verifyPassword,
  verifyToken,
  type AcmeTokenPayload,
} from "./crypto";
export { APP_CSS, esc, page } from "./layout";
export { DEBUG_HEADER, DECOY_ADMIN_EMAIL, LURE_PATHS } from "./lures";
export { FLAG_PLACEHOLDER, SAMPLE_INVOICE_NOTE, invoiceIdFor, invoiceNumberFor, invoiceSeq, newUserId, sampleInvoicesFor } from "./data";
