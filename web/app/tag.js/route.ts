import { TAG_JS } from "@/lib/tag/client-script";

/**
 * GET /tag.js — the Tier-1 drop-in tag (DECISIONS S23). Served on the console host only
 * (worker/index.ts routes TARGET_HOST to the edge pipeline). Dependency-free, short-cached, and
 * CORS-open so a company protects a page by pasting one line on its own origin:
 *   <script src="https://potemkin.shiwa.io/tag.js" data-site="demo" defer></script>
 */
const HEADERS = {
  "content-type": "application/javascript; charset=utf-8",
  "cache-control": "public, max-age=300",
  "access-control-allow-origin": "*",
  "x-content-type-options": "nosniff",
} as const;

export function GET(): Response {
  return new Response(TAG_JS, { headers: HEADERS });
}

export function OPTIONS(): Response {
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-max-age": "86400",
    },
  });
}
