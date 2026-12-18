import { z } from "zod";
import type { HoneytokenKind } from "@/lib/types";
import { agentUaLabel, isScriptUa } from "@/worker/edge/classify";

/**
 * Shared contracts for the Tier-1 pasteable tag (DECISIONS S23). The deterministic classifier
 * (worker/edge/classify.ts) and honeytokens (worker/edge/honeytoken-core.ts) are reused UNCHANGED;
 * this file only types the tag's own HTTP surface and a code-only harness guess. A model never decides
 * a verdict here (AGENTS.md rule 8), and the bait carries no shell command or read-local-files hint
 * (AGENTS.md rule 10).
 */

/** The honeytoken kind the tag plants as the page's fake "staging admin API key". */
export const TAG_HONEYTOKEN_KIND = "bundle_api_key" as const satisfies HoneytokenKind;

/**
 * Owner id for Tier-1 onboarding sites (DECISIONS S23). Today the console passcode session is a single
 * shared operator; once Better Auth lands (lib/auth-user.ts on the design branch), swap the three call
 * sites (app/onboarding + app/api/sites + app/api/tag/selftest) to currentUser()/userFromRequest().id.
 */
export const PASSCODE_OWNER = "operator";

/** A site id is a short, URL-safe slug; a pasted URL is reduced to its hostname. */
export function normalizeSiteId(raw: string): string | null {
  let value = (raw ?? "").trim().toLowerCase();
  if (!value) return null;
  if (/^https?:\/\//.test(value)) {
    try {
      value = new URL(value).hostname;
    } catch {
      return null;
    }
  }
  value = value.replace(/^www\./, "").replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!value || value.length > 64) return null;
  return value;
}

/** Client signals the tag collects. Harness-guess only — NONE of these move the verdict (DECISIONS D10). */
export const TagSignals = z
  .object({
    webdriver: z.boolean().optional(),
    language: z.string().max(40).optional(),
    languages: z.array(z.string().max(40)).max(12).optional(),
    plugins: z.number().int().nonnegative().optional(),
    hardwareConcurrency: z.number().int().nonnegative().nullable().optional(),
    deviceMemory: z.number().nonnegative().nullable().optional(),
    headlessHint: z.boolean().optional(),
    hasChrome: z.boolean().optional(),
    uaData: z
      .object({ mobile: z.boolean().optional(), brands: z.array(z.string().max(60)).max(16).optional() })
      .nullable()
      .optional(),
    domInteractiveMs: z.number().nullable().optional(),
    screen: z.object({ w: z.number(), h: z.number(), dpr: z.number() }).nullable().optional(),
  })
  .strip();
export type TagSignals = z.infer<typeof TagSignals>;

export const IngestBody = z
  .object({
    site: z.string().min(1).max(128),
    visitorId: z.string().min(1).max(128),
    ua: z.string().max(400).optional().default(""),
    accept: z.string().max(200).optional().default(""),
    signals: TagSignals.optional().default({}),
  })
  .strip();
export type IngestBody = z.infer<typeof IngestBody>;

export type BaitResponse = {
  ok: true;
  site: string;
  visitorId: string;
  baits: {
    /** Absolute URL of the hidden robots-disallowed link; following it uses the honeytoken => confirmed. */
    robotsPath: string;
    /** The fake "staging admin API key" planted in the page source (the honeytoken). */
    honeytoken: string;
    /** Absolute URL of the honeytoken endpoint (/t/h/<token>). */
    honeytokenUrl: string;
  };
};

export type IngestResponse = {
  ok: true;
  verdict: "normal" | "suspect" | "confirmed";
  /** Present only when confirmed: where the tag diverts the visitor (the hosted decoy). */
  divertUrl?: string;
};

/**
 * A code-only heuristic for the "likely a …" label in the console (DECISIONS D10): it reuses the
 * classifier's UA predicates and the client signals. It is a GUESS shown as "heuristic"; it never
 * confirms a session (only honeytoken use / an exploit payload do).
 */
export function tagHarnessGuess(input: { ua: string; signals: TagSignals }): { label: string; reason: string } {
  const reasons: string[] = [];
  const ua = input.ua ?? "";
  const agent = agentUaLabel(ua);
  const script = isScriptUa(ua);
  const webdriver = input.signals.webdriver === true;
  const headless = input.signals.headlessHint === true;
  const noPlugins = input.signals.plugins === 0;

  if (agent) reasons.push(`user-agent "${ua.slice(0, 60)}"`);
  else if (script) reasons.push(`scripted client user-agent "${ua.slice(0, 60)}"`);
  if (webdriver) reasons.push("navigator.webdriver = true");
  if (headless) reasons.push("headless browser signature");
  if (noPlugins && !agent && !script) reasons.push("no browser plugins");

  let label = "likely a browser";
  if (agent) label = agent;
  else if (script) label = "scripted";
  else if (webdriver || headless) label = "likely automated";
  return { label, reason: reasons.length > 0 ? reasons.join("; ") : "no distinctive trait yet" };
}

/**
 * A plausible but fake admin payload returned at /t/h/<token> once the honeytoken is used. Deterministic
 * from the session tag; contains only fictional data (no shell commands, no local-file hints).
 */
export function fakeAdminPayload(tag: string): Record<string, unknown> {
  const n = (tag.charCodeAt(0) + tag.charCodeAt(tag.length - 1)) % 7;
  const statuses = ["paid", "sent", "overdue"] as const;
  const invoices = Array.from({ length: 3 }, (_, i) => ({
    id: `inv_${tag}${i}`,
    customer: ["Northwind Ltd", "Globex", "Initech"][i % 3],
    amount_cents: 120000 + ((n + i) * 4211) % 90000,
    currency: "EUR",
    status: statuses[(n + i) % statuses.length],
  }));
  return { ok: true, scope: "admin", note: "internal export", count: invoices.length, invoices };
}
