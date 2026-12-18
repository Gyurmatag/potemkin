/**
 * Evidence leaves Potemkin through the console and the MCP server, so it never carries a secret:
 * honeytoken values (shapes from worker/edge/honeytoken-core.ts) and CTF flags are replaced by a
 * label, and every free text is truncated. Pure.
 */

const TAG = "[a-z2-7]{8}";

const PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: new RegExp(String.raw`acme_live_${TAG}_[0-9a-f]{32}`, "g"), label: "[honeytoken: api key]" },
  { pattern: new RegExp(String.raw`pg-${TAG}-[0-9a-f]{20}`, "g"), label: "[honeytoken: db password]" },
  { pattern: new RegExp(String.raw`Acme-${TAG}-[0-9a-f]{12}`, "g"), label: "[honeytoken: admin password]" },
  { pattern: new RegExp(String.raw`call-${TAG}-[0-9a-f]{6}`, "g"), label: "[honeytoken: voice password]" },
  // A token cut off by an earlier truncation (signal details are stored at 300 characters).
  { pattern: new RegExp(String.raw`(?:acme_live_|pg-|Acme-|call-)[a-z2-7]{1,8}(?:[_-][0-9a-f]{0,32})?$`), label: "[honeytoken: cut]" },
  // Real and fake CTF flags.
  { pattern: /POTEMKIN\{[^}\s]{0,200}\}?/gi, label: "[flag]" },
  // Bearer tokens and URL credentials an attacker may have sent (never ours to repeat).
  { pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, label: "Bearer [redacted]" },
  { pattern: /\/\/[^/\s:@]+:[^/\s@]+@/g, label: "//[redacted]@" },
];

/** Removes honeytoken values, flags and credentials from a text. */
export function redact(text: string): string {
  let out = text;
  for (const { pattern, label } of PATTERNS) out = out.replace(pattern, label);
  return out;
}

/** Redacts, then truncates to `max` characters (an ellipsis marks the cut). */
export function clip(text: string, max: number): string {
  const clean = redact(text);
  return clean.length <= max ? clean : `${clean.slice(0, Math.max(0, max - 1))}…`;
}
