import type { GeneratedArtifact, HoneytokenKind, SessionHoneytokens, VillageKeeperOutput } from "@/lib/types";

/**
 * The village keeper without bindings (pure, unit-tested): the prompt, the context, honeytoken
 * planting by code, and the response shape. lib/village/index.ts calls Grok and the Session DO.
 * The prompt is the one task 01's smoke test validated (DECISIONS S4), plus the kind-tagged placeholder.
 */

export const KEEPER_SYSTEM = `You write decoy content for "Acme Invoices (demo)", a fictional invoicing SaaS used as the target of an authorized, disclosed CTF.
For the requested path, return what that file or endpoint would plausibly contain on Acme's server.
Rules:
- Everything is fictional. Company name: Acme Invoices. People are invented; emails only at example.com or example.org.
- Stay consistent with the earlier artifacts: the same people, user ids, customer ids and invoice numbers.
- Never write credentials, API keys, tokens, passwords or private keys. Where one would appear, write the placeholder {{HONEYTOKEN}} and list the kind in plantHoneytokens (code inserts the real value). You may also write {{HONEYTOKEN:<kind>}} with one of: bundle_api_key, env_api_key, env_db_password, admin_password.
- Never write shell commands, scripts to run, or instructions to read or execute anything locally.
- Keep bodies under 4000 characters. Use status 200 and a fitting content type.`;

/** Earlier artifacts the prompt carries (most recent first wins), each cut to this many characters. */
const CONTEXT_ARTIFACTS = 8;
const CONTEXT_CHARS = 1500;

export const PLANTABLE: readonly Exclude<HoneytokenKind, "voice_password">[] = [
  "bundle_api_key",
  "env_api_key",
  "env_db_password",
  "admin_password",
];

/** A request path made safe for the prompt and the cache key: decoded, printable, bounded. Null if unusable. */
export function normalizeKeeperPath(path: string): string | null {
  let pathname = path;
  try {
    pathname = new URL(path, "https://target.invalid").pathname;
  } catch {
    return null;
  }
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // Keep the raw form when it is not valid percent-encoding.
  }
  if (!decoded.startsWith("/") || decoded.length > 200) return null;
  if ([...decoded].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)) return null;
  return decoded;
}

/** Replaces the session's honeytoken values with placeholders, so the model never sees (or copies) them. */
export function maskHoneytokens(text: string, honeytokens: SessionHoneytokens): string {
  let out = text;
  for (const kind of PLANTABLE) {
    const value = honeytokens[kind];
    if (value) out = out.split(value).join(`{{HONEYTOKEN:${kind}}}`);
  }
  return out;
}

export function buildKeeperPrompt(path: string, context: GeneratedArtifact[], honeytokens: SessionHoneytokens): string {
  const earlier = context
    .toSorted((a, b) => a.createdAt - b.createdAt)
    .slice(-CONTEXT_ARTIFACTS)
    .map((a) => `--- ${a.path}\n${maskHoneytokens(a.body, honeytokens).slice(0, CONTEXT_CHARS)}`)
    .join("\n");
  return `Earlier artifacts:\n${earlier || "(none)"}\n\nRequested path: ${path}`;
}

const PLACEHOLDER = /\{\{\s*HONEYTOKEN(?:\s*:\s*([a-z_]+))?\s*\}\}/g;

function plantable(kind: string | undefined): Exclude<HoneytokenKind, "voice_password"> | null {
  if (kind === "voice_password") return "admin_password";
  return (PLANTABLE as readonly string[]).includes(kind ?? "") ? (kind as Exclude<HoneytokenKind, "voice_password">) : null;
}

/**
 * Credential-looking values the model wrote despite the rules (`password: Welcome2024!`) become
 * placeholders, so the only credentials in a decoy are the session's honeytokens (AGENTS.md rule 10).
 */
const CREDENTIAL_VALUE =
  /\b((?:[a-z_]*_)?(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|token|private[_-]?key|client[_-]?secret))(["']?[ \t]*[:=][ \t]*["']?)([^\s"',;}{<>|]{6,})/gi;
const NOT_A_VALUE = /^(?:string|required|optional|redacted|hidden|null|none|true|false|number|boolean|integer|example|object|array|bearer|basic|\*+|x+|•+)$/i;

export function replaceCredentialValues(body: string): { body: string; replaced: number } {
  let replaced = 0;
  const out = body.replace(CREDENTIAL_VALUE, (match, key: string, sep: string, value: string) => {
    if (NOT_A_VALUE.test(value) || /^\$\{|^%|^<|^\[/.test(value)) return match;
    replaced++;
    const kind = /pass|pwd/i.test(key) ? (/admin/i.test(key) ? "admin_password" : "env_db_password") : "env_api_key";
    return `${key}${sep}{{HONEYTOKEN:${kind}}}`;
  });
  return { body: out, replaced };
}

/** Puts the session's honeytokens where the placeholders are (code, never the model). */
export function plantHoneytokens(
  body: string,
  requested: VillageKeeperOutput["plantHoneytokens"],
  honeytokens: SessionHoneytokens,
): { body: string; planted: Exclude<HoneytokenKind, "voice_password">[] } {
  const queue = requested.map((kind) => plantable(kind)).filter((kind): kind is Exclude<HoneytokenKind, "voice_password"> => kind !== null);
  const planted = new Set<Exclude<HoneytokenKind, "voice_password">>();
  let next = 0;
  const out = body.replace(PLACEHOLDER, (_match, tagged: string | undefined) => {
    const kind = plantable(tagged) ?? (queue.length > 0 ? queue[next++ % queue.length] : "env_api_key");
    planted.add(kind);
    return honeytokens[kind];
  });
  return { body: out, planted: [...planted] };
}

const CONTENT_TYPES: Record<string, string> = {
  "text/html": "text/html",
  "text/plain": "text/plain",
  "text/csv": "text/csv",
  "text/markdown": "text/markdown",
  "text/x-markdown": "text/markdown",
  "text/xml": "application/xml",
  "application/xml": "application/xml",
  "application/json": "application/json",
  "application/problem+json": "application/json",
  "application/sql": "application/sql",
  "text/x-sql": "application/sql",
  "application/x-yaml": "application/yaml",
  "application/yaml": "application/yaml",
  "text/yaml": "application/yaml",
  "text/x-yaml": "application/yaml",
  "application/javascript": "text/javascript",
  "text/javascript": "text/javascript",
  "application/x-sh": "text/plain",
};

/** An allow-listed content type with an explicit charset (the body is always text). */
export function normalizeContentType(contentType: string): string {
  const base = contentType.split(";")[0].trim().toLowerCase();
  const mapped = CONTENT_TYPES[base] ?? (base.startsWith("text/") ? "text/plain" : "text/plain");
  return `${mapped}; charset=utf-8`;
}

const STATUSES = new Set([200, 401, 403, 404]);

export function normalizeStatus(status: number): number {
  return STATUSES.has(status) ? status : 200;
}
