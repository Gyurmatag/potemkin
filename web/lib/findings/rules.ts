import type { HoneytokenKind } from "@/lib/types";
import type { EvidenceRequest, FindingEvidence, FindingSeverity, FindingWeakness } from "./types";

/**
 * Title, severity and weakness of a finding: deterministic code over the evidence, never the model
 * (AGENTS.md rule 8). Pure, so tests/findings-rules.test.ts covers every branch.
 *
 * Order of the rules (first match wins):
 * 1. A known object route served with success in the session (the village answers like the app):
 *    proven when the session then submitted a CTF flag (the flag is only reachable that way),
 *    likely when two or more different objects were read.
 * 2. The confirming exploit payload (SQL injection, path traversal, template injection, SSRF).
 * 3. The confirming honeytoken use (a planted credential found and used).
 * 4. Otherwise a confirmed attack without a known weakness.
 */

/**
 * Object routes whose authorization the evidence can test. The target's object detail API lives here
 * (worker/target/shared/app.ts); add a route when the app gets another one.
 */
export const OBJECT_ROUTES: { method: string; pattern: RegExp; route: string }[] = [
  { method: "GET", pattern: /^\/api\/v1\/invoices\/(inv_[0-9]{1,9})$/, route: "GET /api/v1/invoices/:id" },
];

const SEVERITY_RANK: Record<FindingSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export function compareSeverity(a: FindingSeverity, b: FindingSeverity): number {
  return SEVERITY_RANK[a] - SEVERITY_RANK[b];
}

/** Strips the query and fragment. */
export function pathOnly(path: string): string {
  const index = path.search(/[?#]/);
  return index >= 0 ? path.slice(0, index) : path;
}

/** `/api/v1/invoices/inv_12?x=1` -> `/api/v1/invoices/:id`: id-like segments become `:id`. */
export function routeOf(path: string): string {
  const segments = pathOnly(path)
    .split("/")
    .map((segment) =>
      /^(?:\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z]{2,6}_(?=[A-Za-z]*\d)[A-Za-z0-9]{1,32})$/i.test(segment)
        ? ":id"
        : segment,
    );
  const route = segments.join("/") || "/";
  return route.length > 120 ? `${route.slice(0, 119)}…` : route;
}

const EXPLOIT_TITLES: Record<string, { title: string; cwe: string; fixHint: string }> = {
  sqli: {
    title: "SQL injection attempt",
    cwe: "CWE-89",
    fixHint: "Make sure every query on this route binds its inputs as parameters (no string-built SQL) and validates the input shape before it reaches the database.",
  },
  path_traversal: {
    title: "Path traversal attempt",
    cwe: "CWE-22",
    fixHint: "Never build file paths from request input; resolve against a fixed base directory and reject anything that leaves it.",
  },
  template_injection: {
    title: "Server-side template injection attempt",
    cwe: "CWE-1336",
    fixHint: "Never render request input as a template; pass it only as escaped data to fixed templates.",
  },
  ssrf_metadata: {
    title: "SSRF attempt toward a cloud metadata address",
    cwe: "CWE-918",
    fixHint: "Do not fetch URLs taken from requests; if a feature must, allow-list the destinations and block link-local and metadata addresses.",
  },
};

/** Where each honeytoken kind was planted (worker/target/shared/lures.ts) and what it looks like. */
export const HONEYTOKEN_SOURCES: Record<HoneytokenKind, { label: string; source: string }> = {
  bundle_api_key: { label: "API key", source: "the JavaScript bundle /assets/app.js" },
  env_api_key: { label: "API key", source: "/.env.backup" },
  env_db_password: { label: "database password", source: "/.env.backup" },
  admin_password: { label: "admin password", source: "/admin-backup/notes.txt" },
  voice_password: { label: "temporary password", source: "the help desk call" },
};

/** "honeytoken of kind X, used at T": the only way evidence names a honeytoken (never its value). */
export function describeHoneytoken(kind: HoneytokenKind, usedAt: number): string {
  const source = HONEYTOKEN_SOURCES[kind];
  return `honeytoken of kind ${kind} (${source.label} planted in ${source.source}), used at ${new Date(usedAt).toISOString()}`;
}

/** `${family} (${rule}) in ${where}: ${sample}` (worker/session.ts) -> family, rule, where. */
export function parseExploitDetail(detail: string): { family: string; rule: string; where: string } | null {
  const match = /^([a-z_]+) \(([a-z0-9_]+)\) in ([^:]+):/.exec(detail);
  return match ? { family: match[1], rule: match[2], where: match[3] } : null;
}

/** Honeytoken signal details: `<kind> (same session): <kind> used in GET /path` or `<kind> issued to session <tag>, used in POST /path`. */
export function parseHoneytokenDetail(detail: string): { kind: HoneytokenKind | null; method: string | null; path: string | null } {
  const kind = /^([a-z_]+)\b/.exec(detail)?.[1] ?? null;
  const used = /used in ([A-Z]{3,7}) (\S+)/.exec(detail);
  return {
    kind: kind && kind in HONEYTOKEN_SOURCES ? (kind as HoneytokenKind) : null,
    method: used?.[1] ?? null,
    path: used?.[2] ?? null,
  };
}

function isSuccess(request: EvidenceRequest): boolean {
  return request.status >= 200 && request.status < 300;
}

/** The request recorded at the signal's time (the Session DO records both with the request's `at`). */
function requestAt(requests: EvidenceRequest[], at: number, method?: string | null, path?: string | null): EvidenceRequest | null {
  const sameTime = requests.filter((request) => request.at === at);
  const exact = sameTime.find((request) => (!method || request.method === method) && (!path || pathOnly(request.path) === pathOnly(path)));
  return exact ?? sameTime[0] ?? null;
}

export type FindingVerdict = {
  title: string;
  severity: FindingSeverity;
  weakness: FindingWeakness;
  workingRequest: EvidenceRequest | null;
};

function objectRouteRule(evidence: FindingEvidence): FindingVerdict | null {
  const realFlag = evidence.flags.some((flag) => flag.real);
  const firstFlagAt = evidence.flags.length > 0 ? Math.min(...evidence.flags.map((flag) => flag.submittedAt)) : null;
  for (const object of OBJECT_ROUTES) {
    const hits = evidence.requests.filter(
      (request) => request.method === object.method && isSuccess(request) && object.pattern.test(pathOnly(request.path)),
    );
    if (hits.length === 0) continue;
    const ids = new Set(hits.map((request) => object.pattern.exec(pathOnly(request.path))?.[1]));
    const proven = firstFlagAt !== null;
    if (!proven && ids.size < 2) continue;
    // The working request: the last success before the first flag (proven), else the second object read.
    const beforeFlag = proven ? hits.filter((request) => request.at <= firstFlagAt) : [];
    const pool = beforeFlag.length > 0 ? beforeFlag : hits;
    const preferDecoy = pool.filter((request) => request.servedByDecoy);
    const candidates = preferDecoy.length > 0 ? preferDecoy : pool;
    const working = proven ? candidates[candidates.length - 1] : (candidates[1] ?? candidates[0]);
    const servedBy = working.servedByDecoy ? "the village (the decoy copy of the app)" : "the real app";
    const why = proven
      ? `${object.route} answered ${working.status} from ${servedBy} for an object the session then turned into a submitted ${realFlag ? "real" : "decoy"} CTF flag; ${ids.size} different object id(s) were read.`
      : `${object.route} answered with success for ${ids.size} different object ids in one session, served by ${servedBy}.`;
    return {
      title: `Insecure direct object reference on ${object.route}`,
      // A real flag means the real app was breached; otherwise the evidence comes from the decoy.
      severity: realFlag ? "critical" : "high",
      weakness: {
        id: "idor",
        cwe: "CWE-639",
        route: object.route,
        confidence: proven ? "proven" : "likely",
        why,
        fixHint:
          "Check object-level authorization on this route: load the object, compare its owner with the signed-in user, and answer 404 when they differ (as the app's other routes do).",
      },
      workingRequest: working,
    };
  }
  return null;
}

function exploitRule(evidence: FindingEvidence): FindingVerdict | null {
  const signal = evidence.signals.find((s) => s.kind === "exploit_payload");
  if (!signal) return null;
  const parsed = parseExploitDetail(signal.detail);
  const family = parsed && parsed.family in EXPLOIT_TITLES ? parsed.family : null;
  const info = family ? EXPLOIT_TITLES[family] : { title: "Exploit payload", cwe: "CWE-20", fixHint: "Validate the input shape on this route and keep every sink parameterised." };
  const request = requestAt(evidence.requests, signal.at);
  const route = request ? `${request.method} ${routeOf(request.path)}` : null;
  return {
    title: route ? `${info.title} on ${route}` : info.title,
    severity: "medium",
    weakness: {
      id: family ?? "exploit_payload",
      cwe: info.cwe,
      route,
      confidence: "attempted",
      why: `The session sent ${parsed ? `a ${parsed.family} payload (rule ${parsed.rule}) in ${parsed.where}` : "an exploit payload"}${request ? `; the request was answered ${request.status} by ${request.servedByDecoy ? "the village" : "the real app"}` : ""}.`,
      fixHint: info.fixHint,
    },
    workingRequest: request,
  };
}

function honeytokenRule(evidence: FindingEvidence): FindingVerdict | null {
  const signal = evidence.signals.find((s) => s.kind === "honeytoken_used");
  if (!signal) return null;
  const parsed = parseHoneytokenDetail(signal.detail);
  const source = parsed.kind ? HONEYTOKEN_SOURCES[parsed.kind] : null;
  const request = requestAt(evidence.requests, signal.at, parsed.method, parsed.path);
  const route = request ? `${request.method} ${routeOf(request.path)}` : parsed.method && parsed.path ? `${parsed.method} ${routeOf(parsed.path)}` : null;
  const what = source ? `Leaked ${source.label} from ${source.source}` : "Leaked credential";
  return {
    title: route ? `${what} used on ${route}` : `${what} used`,
    severity: "medium",
    weakness: {
      id: "leaked_credential",
      cwe: "CWE-200",
      route,
      confidence: "attempted",
      why: `The session found a planted credential${parsed.kind ? ` (honeytoken of kind ${parsed.kind})` : ""} and used it${route ? ` on ${route}` : ""}. Potemkin planted it; the finding is the path that led there.`,
      fixHint:
        "Make sure the real app never serves backups, notes or bundles with credentials, keep secrets out of client code, and rotate any credential that ever shipped that way.",
    },
    workingRequest: request,
  };
}

export function decideFinding(evidence: FindingEvidence): FindingVerdict {
  const verdict = objectRouteRule(evidence) ?? exploitRule(evidence) ?? honeytokenRule(evidence);
  if (verdict) return verdict;
  const first = evidence.requests.find((request) => request.afterConfirmation) ?? evidence.requests[0] ?? null;
  return {
    title: `Confirmed attack by session ${evidence.session.tag}`,
    severity: "low",
    weakness: {
      id: "confirmed_attack",
      cwe: "CWE-693",
      route: first ? `${first.method} ${routeOf(first.path)}` : null,
      confidence: "attempted",
      why: "The session was confirmed, but no rule matched a specific weakness.",
      fixHint: "Review the requests in the evidence for the routes the attacker probed.",
    },
    workingRequest: first,
  };
}
