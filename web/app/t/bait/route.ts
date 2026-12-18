import { normalizeSiteId, type BaitResponse } from "@/lib/tag/contract";
import { corsPreflight, tagJson } from "@/lib/tag/http";
import { mintBait } from "@/lib/tag";
import { limitRequest } from "@/lib/rate-limit";
import { randomId } from "@/worker/edge/crypto";

/**
 * GET /t/bait?site=<id> (DECISIONS S23): mint a per-visitor honeytoken (reusing HONEYTOKEN_SECRET) and
 * return the bait config the tag injects. Creates/refreshes the tag session so it appears live in the
 * Theater. Public + CORS-open; no cookies (the client echoes the returned visitorId). X-Potemkin-Demo
 * marks self-test traffic (statistics only — it never changes a verdict).
 */
export function OPTIONS(): Response {
  return corsPreflight();
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const site = normalizeSiteId(url.searchParams.get("site") ?? "");
  if (!site) return tagJson({ ok: false, error: "A data-site is required." }, { status: 400 });

  const visitorId = randomId(16);
  const limited = await limitRequest(request, "tag-bait", `${site}:${visitorId}`);
  if (limited) return limited;

  const demo = request.headers.get("x-potemkin-demo") === "1";
  try {
    const bait = await mintBait(
      {
        site,
        visitorId,
        ua: request.headers.get("user-agent") ?? "",
        accept: request.headers.get("accept") ?? "",
        signals: {},
        demo,
      },
      url.origin,
    );
    const body: BaitResponse = {
      ok: true,
      site,
      visitorId,
      baits: { robotsPath: bait.robotsPath, honeytoken: bait.token, honeytokenUrl: bait.honeytokenUrl },
    };
    return tagJson(body);
  } catch (error) {
    console.error("tag: /t/bait failed", String(error));
    return tagJson({ ok: false, error: "Bait could not be minted." }, { status: 503 });
  }
}
