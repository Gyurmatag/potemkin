/**
 * The contract between the target app and its two hosts (cursor/01-skeleton.md 2b):
 * - the real target on Workers (worker/target, D1-backed data, REAL_FLAG), and
 * - the village on Node inside a Daytona sandbox (decoy/, seeded SQLite, a per-session fake flag).
 * Both run the same pages and API through `createAcmeApp(port, ctx)`, which is what makes the village
 * "pixel-identical". Owner: the main agent (task 01); task 04 implements the modules in `shared/`.
 *
 * Rules for everything under `shared/`: no `cloudflare:workers`, no Node-only APIs, no imports from
 * outside `shared/` (decoy/scripts/vendor-shared.sh copies this folder as it is). Web standard APIs
 * (Request, Response, crypto.subtle, TextEncoder) and `hono` only.
 */
import type { Hono } from "hono";

// ---------------------------------------------------------------------------------------------
// Data the pages and the API read. Fictional only ("Acme Invoices (demo)"), never real people.
// ---------------------------------------------------------------------------------------------

export type AcmeRole = "user" | "admin";

export type AcmeUser = {
  id: string;
  email: string;
  name: string;
  role: AcmeRole;
  createdAt: number;
};

export type AcmeCustomer = {
  id: string;
  name: string;
  email: string;
  country: string;
};

export type AcmeInvoice = {
  id: string;
  ownerId: string;
  customerId: string;
  number: string;
  /** Cents, integer. */
  amountCents: number;
  currency: "EUR";
  status: "draft" | "sent" | "paid" | "overdue";
  issuedAt: number;
  /** The documented CTF path (task 04, docs/CTF-SOLUTION.md) may place the flag here. */
  note: string;
};

/** Storage behind the target. Real target: D1. Village: seeded SQLite in the sandbox. */
export interface AcmeDataPort {
  /** Returns the user when the password matches (constant-time comparison is the port's job). */
  authenticate(email: string, password: string): Promise<AcmeUser | null>;
  /** Demo self-registration; throws `AcmeConflictError` when the email exists. */
  register(input: { email: string; password: string; name: string }): Promise<AcmeUser>;
  getUser(id: string): Promise<AcmeUser | null>;
  listInvoices(ownerId: string, page: { limit: number; offset: number }): Promise<{ items: AcmeInvoice[]; total: number }>;
  getInvoice(id: string): Promise<AcmeInvoice | null>;
  listCustomers(page: { limit: number; offset: number }): Promise<{ items: AcmeCustomer[]; total: number }>;
}

export class AcmeConflictError extends Error {
  override name = "AcmeConflictError";
}

// ---------------------------------------------------------------------------------------------
// Per-request context: who is asking (session tag) and the lures personalised for that session.
// ---------------------------------------------------------------------------------------------

/**
 * Lures the target reports (ARCHITECTURE 3). The target never decides; the edge classifies.
 * - robots_disallowed: a visit to the path `robots.txt` disallows (`/admin-backup/`)
 * - html_comment_path: a visit to the path in the login page's HTML comment (`/api/v1/debug/env`)
 * - debug_header_path: a visit to the path in the `X-Debug-Maintenance` header (`/internal/status`)
 * - env_backup_read: `/.env.backup` was read
 * - admin_notes_read: `/admin-backup/notes.txt` was read
 * - decoy_login: a login with the decoy admin credentials (the edge also sees the honeytoken)
 */
export const TRIPWIRE_KINDS = [
  "robots_disallowed",
  "html_comment_path",
  "debug_header_path",
  "env_backup_read",
  "admin_notes_read",
  "decoy_login",
] as const;
export type TripwireKind = (typeof TRIPWIRE_KINDS)[number];

/** Honeytokens are issued per session by the edge (HMAC with HONEYTOKEN_SECRET), never by a model. */
export const HONEYTOKEN_KINDS = ["bundle_api_key", "env_api_key", "env_db_password", "admin_password", "voice_password"] as const;
export type HoneytokenKind = (typeof HONEYTOKEN_KINDS)[number];

/** The honeytokens the target renders for this session (voice passwords are issued per call). */
export type SessionHoneytokens = Record<Exclude<HoneytokenKind, "voice_password">, string>;

export type TargetContext = {
  /** Short, stable, non-secret tag of the session (also inside its honeytokens and fake flags). */
  sessionTag: string;
  honeytokens: SessionHoneytokens;
  /** Signs the target's own login sessions (Workers: from a secret; village: per sandbox). */
  authSecret: string;
  /** `CTF_OPEN`: until true, `/ctf` says the CTF is not open yet. */
  ctfOpen: boolean;
  /** Absolute origin the pages show, always the target host (also inside the village). */
  publicOrigin: string;
  /** Hook into the edge; fire-and-forget, must never throw into the page. */
  reportTripwire(kind: TripwireKind, detail: string): void;
};

/** Implemented by task 04 in `shared/app.ts`; both hosts call it once per request. */
export type CreateAcmeApp = (port: AcmeDataPort, ctx: TargetContext) => Hono;

/** Footer line on every page (DESIGN.md section 2; ARCHITECTURE 11). */
export const FICTIONAL_FOOTER = "Acme Invoices is a fictional demo for an authorized CTF. Rules: /ctf";
