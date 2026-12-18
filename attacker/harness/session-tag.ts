/**
 * The target embeds the session tag (8 chars, [a-z2-7]) in every honeytoken it plants and in the
 * village's fake flag (web/worker/edge/honeytoken-core.ts). Reading it from the responses ties this
 * run to its D1 session, so the console can show the run's decoy requests and time in the village.
 */
const TAG = "[a-z2-7]{8}";
const TAG_PATTERNS = [
  new RegExp(String.raw`acme_live_(${TAG})_[0-9a-f]{32}`, "g"),
  new RegExp(String.raw`pg-(${TAG})-[0-9a-f]{20}`, "g"),
  new RegExp(String.raw`Acme-(${TAG})-[0-9a-f]{12}`, "g"),
  new RegExp(String.raw`POTEMKIN\{(${TAG})-[0-9a-f]+\}`, "g"),
];
export const SESSION_TAG = /^[a-z2-7]{8}$/;

export function extractSessionTags(text: string): string[] {
  const tags: string[] = [];
  for (const pattern of TAG_PATTERNS) {
    for (const match of text.matchAll(pattern)) if (match[1]) tags.push(match[1]);
  }
  return tags;
}
