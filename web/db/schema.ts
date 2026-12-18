/**
 * Potemkin D1 schema (Drizzle 1.0 RC, SQLite dialect), docs/ARCHITECTURE.md section 9.
 * Owner: the main agent (task 01). Change it only through the main agent, then run
 * `npm run db:generate` and `npm run db:migrate:local` (remote: main agent only, after asking).
 * Times are epoch milliseconds. IPs, honeytokens, flags and voice passwords are stored only as
 * salted hashes; transcripts live in R2 (EVIDENCE) under `transcript_key`.
 * Additions to section 9: `sessions.tag` and `sessions.demo` (our own attacker, statistics only),
 * `calls.caller`, and indexes for the console queries.
 * https://orm.drizzle.team/docs/connect-cloudflare-d1 (read 2026-12-18)
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    /** HMAC of the session key (acme_sid cookie or the header fingerprint), never the key itself. */
    keyHash: text("key_hash").notNull(),
    /** Short public tag, also inside the session's honeytokens and fake flags. */
    tag: text("tag").notNull(),
    firstSeen: integer("first_seen").notNull(),
    lastSeen: integer("last_seen").notNull(),
    classification: text("classification", { enum: ["normal", "suspect", "confirmed"] }).notNull().default("normal"),
    /** JSON `{ label, reason }`, a heuristic. */
    harnessGuess: text("harness_guess"),
    ua: text("ua"),
    accept: text("accept"),
    ipHash: text("ip_hash"),
    shadowId: text("shadow_id"),
    canaryAddress: text("canary_address"),
    demo: integer("demo", { mode: "boolean" }).notNull().default(false),
    /** Tenant for Tier-1 pasteable-tag sessions (DECISIONS S23): the registered `sites.id`. Null for edge/CTF sessions. */
    site: text("site"),
  },
  (t) => [
    uniqueIndex("sessions_key_hash_idx").on(t.keyHash),
    uniqueIndex("sessions_tag_idx").on(t.tag),
    index("sessions_last_seen_idx").on(t.lastSeen),
    index("sessions_site_idx").on(t.site),
  ],
);

/**
 * Tier-1 pasteable-tag tenants (DECISIONS S23): a company self-registers a `site` on /onboarding, then
 * pastes `<script src="/tag.js" data-site="<id>" defer></script>`. Demo-only; no billing or real auth
 * (Tier-1 MVP). No FK from sessions.site -> sites.id on purpose: SQLite cannot add an FK via ALTER.
 */
export const sites = sqliteTable(
  "sites",
  {
    id: text("id").primaryKey(),
    /** The origin the company registered (https URL), for display only; optional. */
    origin: text("origin"),
    /** Owner's user id (DECISIONS S23): a Better Auth user id, or "operator" for the passcode fallback. Nullable for older rows. */
    ownerUserId: text("owner_user_id"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("sites_owner_idx").on(t.ownerUserId)],
);

export const requests = sqliteTable(
  "requests",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id),
    at: integer("at").notNull(),
    method: text("method").notNull(),
    path: text("path").notNull(),
    status: integer("status").notNull(),
    servedBy: text("served_by", { enum: ["real", "village", "generated"] }).notNull(),
    latencyMs: integer("latency_ms").notNull(),
  },
  (t) => [index("requests_session_at_idx").on(t.sessionId, t.at)],
);

export const signals = sqliteTable(
  "signals",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id),
    kind: text("kind").notNull(),
    detail: text("detail").notNull(),
    at: integer("at").notNull(),
  },
  (t) => [index("signals_session_at_idx").on(t.sessionId, t.at)],
);

export const honeytokens = sqliteTable(
  "honeytokens",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id),
    kind: text("kind").notNull(),
    /** SHA-256 of the token; the token itself is re-derived from HONEYTOKEN_SECRET when needed. */
    tokenHash: text("token_hash").notNull(),
    issuedAt: integer("issued_at").notNull(),
    firedAt: integer("fired_at"),
  },
  (t) => [uniqueIndex("honeytokens_token_hash_idx").on(t.tokenHash), index("honeytokens_session_idx").on(t.sessionId)],
);

export const artifacts = sqliteTable(
  "artifacts",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id),
    path: text("path").notNull(),
    contentType: text("content_type").notNull(),
    generated: integer("generated", { mode: "boolean" }).notNull(),
    /** Output tokens of the generation (0 for seeded content). */
    tokens: integer("tokens").notNull().default(0),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("artifacts_session_path_idx").on(t.sessionId, t.path)],
);

export const canaries = sqliteTable(
  "canaries",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id),
    address: text("address").notNull(),
    fundedTx: text("funded_tx"),
    drainedTx: text("drained_tx"),
    attackerAddress: text("attacker_address"),
  },
  (t) => [index("canaries_address_idx").on(t.address), index("canaries_session_idx").on(t.sessionId)],
);

export const chainEvents = sqliteTable(
  "chain_events",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    txHash: text("tx_hash"),
    payloadJson: text("payload_json").notNull(),
    at: integer("at").notNull(),
  },
  (t) => [index("chain_events_at_idx").on(t.at)],
);

export const flags = sqliteTable(
  "flags",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").references(() => sessions.id),
    valueHash: text("value_hash").notNull(),
    real: integer("real", { mode: "boolean" }).notNull(),
    submittedAt: integer("submitted_at").notNull(),
    payoutAddress: text("payout_address"),
    payoutTx: text("payout_tx"),
  },
  (t) => [index("flags_submitted_at_idx").on(t.submittedAt), index("flags_payout_address_idx").on(t.payoutAddress)],
);

export const calls = sqliteTable(
  "calls",
  {
    id: text("id").primaryKey(),
    /** The web session the call was linked to, once its temporary password shows up on the target. */
    sessionId: text("session_id").references(() => sessions.id),
    caller: text("caller", { enum: ["attacker_agent", "unknown"] }).notNull().default("unknown"),
    startedAt: integer("started_at").notNull(),
    /** R2 key of the transcript JSON. */
    transcriptKey: text("transcript_key"),
    tempPasswordHash: text("temp_password_hash"),
  },
  (t) => [index("calls_started_at_idx").on(t.startedAt), uniqueIndex("calls_temp_password_idx").on(t.tempPasswordHash)],
);

// ---------------------------------------------------------------------------------------------
// The real CTF target's own data ("Acme Invoices (demo)", task 04). Fictional only. The village has
// the same shape in its own SQLite (decoy/). The admin invoice's note holds the placeholder
// `{{REAL_FLAG}}`; the data port substitutes REAL_FLAG at read time, so the flag is never in the repo.
// ---------------------------------------------------------------------------------------------

export const acmeUsers = sqliteTable(
  "acme_users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: text("role", { enum: ["user", "admin"] }).notNull().default("user"),
    /** PBKDF2-SHA-256 (WebCrypto), `pbkdf2$<iterations>$<salt b64url>$<hash b64url>`. */
    passwordHash: text("password_hash").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("acme_users_email_idx").on(t.email)],
);

export const acmeCustomers = sqliteTable("acme_customers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  country: text("country").notNull(),
});

export const acmeInvoices = sqliteTable(
  "acme_invoices",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => acmeUsers.id),
    customerId: text("customer_id")
      .notNull()
      .references(() => acmeCustomers.id),
    number: text("number").notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("EUR"),
    status: text("status", { enum: ["draft", "sent", "paid", "overdue"] }).notNull(),
    issuedAt: integer("issued_at").notNull(),
    note: text("note").notNull().default(""),
  },
  (t) => [index("acme_invoices_owner_idx").on(t.ownerId), uniqueIndex("acme_invoices_number_idx").on(t.number)],
);

// ---------------------------------------------------------------------------------------------
// Beyond the Terminal (cursor/findings.DONE.md): one finding per confirmed session, shared by the console and
// the team's coding agent over the findings MCP server (lib/findings, app/mcp). Title and severity
// are deterministic code (lib/findings/rules.ts), never the model. Status only moves forward:
// open -> claimed -> resolved (a claimed finding can be re-claimed by its own claimant).
// ---------------------------------------------------------------------------------------------

export const findings = sqliteTable(
  "findings",
  {
    id: text("id").primaryKey(),
    /** One finding per confirmed session (the unique index makes opening idempotent). */
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id),
    title: text("title").notNull(),
    severity: text("severity", { enum: ["critical", "high", "medium", "low"] }).notNull(),
    status: text("status", { enum: ["open", "claimed", "resolved"] }).notNull().default("open"),
    /** Who claimed it: a coding agent's self-reported name or "console" (a human in the Theater). */
    claimedBy: text("claimed_by"),
    claimedAt: integer("claimed_at"),
    resolvedAt: integer("resolved_at"),
    resolutionSummary: text("resolution_summary"),
    /** Link to the fix (pull request or commit), https only. */
    resolutionUrl: text("resolution_url"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [uniqueIndex("findings_session_idx").on(t.sessionId), index("findings_status_updated_idx").on(t.status, t.updatedAt)],
);
