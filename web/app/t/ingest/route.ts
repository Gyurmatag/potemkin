import { IngestBody, normalizeSiteId, type IngestResponse } from "@/lib/tag/contract";
import { corsPreflight, tagJson } from "@/lib/tag/http";
import { recordIngest } from "@/lib/tag";
import { limitRequest } from "@/lib/rate-limit";

/**
 * POST /t/ingest (DECISIONS S23): refresh the tag session from the client signals and return the
 * current verdict. The verdict is deterministic code (worker/edge/classify.ts reused): the signals feed
 * the harness GUESS only — a tag session confirms solely when the planted honeytoken is used at /t/h.
 * Public + CORS-open; no cookies (visitorId comes in the body). Self-test headers never change a verdict.
 */
export function OPTIONS(): Response {
  return corsPreflight();
}

export async function POST(request: Request): Promise<Response> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return tagJson({ ok: false, error: "Send a JSON body." }, { status: 400 });
  }
  const parsed = IngestBody.safeParse(raw);
  if (!parsed.success) return tagJson({ ok: false, error: "Invalid body." }, { status: 400 });

  const site = normalizeSiteId(parsed.data.site);
  if (!site) return tagJson({ ok: false, error: "Invalid site." }, { status: 400 });

  const limited = await limitRequest(request, "tag-ingest", `${site}:${parsed.data.visitorId}`);
  if (limited) return limited;

  const demo = request.headers.get("x-potemkin-demo") === "1";
  try {
    const result = await recordIngest({
      site,
      visitorId: parsed.data.visitorId,
      ua: parsed.data.ua,
      accept: parsed.data.accept,
      signals: parsed.data.signals,
      demo,
    });
    const body: IngestResponse = { ok: true, verdict: result.verdict, ...(result.divertUrl ? { divertUrl: result.divertUrl } : {}) };
    return tagJson(body);
  } catch (error) {
    console.error("tag: /t/ingest failed", String(error));
    return tagJson({ ok: true, verdict: "normal" });
  }
}
