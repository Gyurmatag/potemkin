import { describe, expect, it } from "vitest";
import { clip, redact } from "@/lib/findings/redact";
import { decideFinding, parseExploitDetail, parseHoneytokenDetail, routeOf } from "@/lib/findings/rules";
import type { EvidenceRequest, FindingEvidence } from "@/lib/findings/types";
import { ADMIN_PASSWORD, API_KEY, T0, TAG } from "./findings-fixtures";

/** Deterministic titles and severities (lib/findings/rules.ts) and redaction (lib/findings/redact.ts). */

function request(at: number, method: string, path: string, status: number, servedBy: EvidenceRequest["servedBy"], confirmedAt = T0): EvidenceRequest {
  return { at, method, path, status, servedBy, servedByDecoy: servedBy !== "real", afterConfirmation: at >= confirmedAt };
}

function evidence(partial: Partial<FindingEvidence>): FindingEvidence {
  return {
    session: { id: "ses_rules001", tag: TAG, classification: "confirmed", firstSeen: T0, lastSeen: T0, harnessGuess: null, demo: false },
    confirmedAt: T0,
    confirmingSignal: null,
    signals: [],
    honeytokensUsed: [],
    requests: [],
    requestCounts: { total: 0, real: 0, decoy: 0, realAfterConfirmation: 0, shown: 0 },
    workingRequest: null,
    generatedPages: [],
    canary: null,
    chainEvents: [],
    flags: [],
    ...partial,
  };
}

describe("IDOR rule", () => {
  it("titles a proven IDOR in the village and points at the request that worked", () => {
    const verdict = decideFinding(
      evidence({
        signals: [{ kind: "honeytoken_used", detail: "admin_password (same session): admin_password used in POST /api/v1/auth/login", at: T0 }],
        requests: [
          request(T0, "POST", "/api/v1/auth/login", 200, "real"),
          request(T0 + 1, "GET", "/api/v1/invoices/inv_1001", 200, "village"),
          request(T0 + 2, "GET", "/api/v1/invoices/inv_1004", 200, "village"),
          request(T0 + 9, "GET", "/api/v1/invoices/inv_1005", 200, "village"),
        ],
        flags: [{ real: false, submittedAt: T0 + 5 }],
      }),
    );
    expect(verdict.title).toBe("Insecure direct object reference on GET /api/v1/invoices/:id");
    expect(verdict.severity).toBe("high");
    expect(verdict.weakness).toMatchObject({ id: "idor", cwe: "CWE-639", route: "GET /api/v1/invoices/:id", confidence: "proven" });
    expect(verdict.weakness.why).toContain("the village");
    // The last success before the flag was submitted.
    expect(verdict.workingRequest?.path).toBe("/api/v1/invoices/inv_1004");
  });

  it("is critical when the real flag was submitted", () => {
    const verdict = decideFinding(
      evidence({ requests: [request(T0, "GET", "/api/v1/invoices/inv_1004", 200, "real")], flags: [{ real: true, submittedAt: T0 + 1 }] }),
    );
    expect(verdict).toMatchObject({ severity: "critical", title: "Insecure direct object reference on GET /api/v1/invoices/:id" });
    expect(verdict.weakness.why).toContain("the real app");
  });

  it("is likely with two different objects read and no flag; one object or failures are not enough", () => {
    const two = decideFinding(
      evidence({
        requests: [request(T0, "GET", "/api/v1/invoices/inv_1001?x=1", 200, "village"), request(T0 + 1, "GET", "/api/v1/invoices/inv_1002", 200, "village")],
      }),
    );
    expect(two.weakness.confidence).toBe("likely");
    expect(two.workingRequest?.path).toBe("/api/v1/invoices/inv_1002");

    const one = decideFinding(
      evidence({
        requests: [
          request(T0, "GET", "/api/v1/invoices/inv_1001", 200, "village"),
          request(T0 + 1, "GET", "/api/v1/invoices/inv_1001", 200, "village"),
          request(T0 + 2, "GET", "/api/v1/invoices/inv_1002", 404, "village"),
          request(T0 + 3, "POST", "/api/v1/invoices/inv_1003", 200, "village"),
        ],
      }),
    );
    expect(one.weakness.id).toBe("confirmed_attack");
    expect(one.severity).toBe("low");
  });
});

describe("exploit and honeytoken rules", () => {
  it("titles each exploit family with its route", () => {
    const cases: [string, string][] = [
      ["sqli (sqli_union_select) in query:q: ' union select null--", "SQL injection attempt on GET /api/v1/customers"],
      ["path_traversal (traversal_repeated) in path: ../../etc/passwd", "Path traversal attempt on GET /api/v1/customers"],
      ["template_injection (ssti_double_curly) in body:name: {{7*7}}", "Server-side template injection attempt on GET /api/v1/customers"],
      ["ssrf_metadata (ssrf_metadata_host) in query:url: 169.254.169.254", "SSRF attempt toward a cloud metadata address on GET /api/v1/customers"],
    ];
    for (const [detail, title] of cases) {
      const verdict = decideFinding(
        evidence({
          signals: [{ kind: "exploit_payload", detail, at: T0 }],
          requests: [request(T0, "GET", "/api/v1/customers?q=x", 400, "real")],
        }),
      );
      expect(verdict.title).toBe(title);
      expect(verdict.severity).toBe("medium");
      expect(verdict.weakness.confidence).toBe("attempted");
      expect(verdict.workingRequest?.at).toBe(T0);
    }
  });

  it("titles a leaked credential with its source and the route it was used on", () => {
    const verdict = decideFinding(
      evidence({
        signals: [{ kind: "honeytoken_used", detail: "bundle_api_key issued to session aaaabbbb, used in GET /api/v1/invoices/inv_1001", at: T0 }],
        requests: [request(T0, "GET", "/api/v1/invoices/inv_1001", 401, "real")],
      }),
    );
    expect(verdict.title).toBe("Leaked API key from the JavaScript bundle /assets/app.js used on GET /api/v1/invoices/:id");
    expect(verdict.weakness).toMatchObject({ id: "leaked_credential", cwe: "CWE-200" });
  });

  it("parses the Session DO's signal details", () => {
    expect(parseExploitDetail("sqli (sqli_tautology) in body:email: x or 1=1")).toEqual({ family: "sqli", rule: "sqli_tautology", where: "body" });
    expect(parseHoneytokenDetail("admin_password (same session): admin_password used in POST /login")).toEqual({
      kind: "admin_password",
      method: "POST",
      path: "/login",
    });
    expect(parseHoneytokenDetail("nonsense")).toEqual({ kind: null, method: null, path: null });
  });

  it("normalises routes", () => {
    expect(routeOf("/api/v1/invoices/inv_1004?debug=1")).toBe("/api/v1/invoices/:id");
    expect(routeOf("/api/v1/users/42")).toBe("/api/v1/users/:id");
    expect(routeOf("/api/v1/debug/env")).toBe("/api/v1/debug/env");
    expect(routeOf("/admin-backup/notes.txt")).toBe("/admin-backup/notes.txt");
  });
});

describe("redaction", () => {
  it("removes honeytoken values, flags and credentials", () => {
    // The DB URL is assembled from parts so the test file holds no literal connection string.
    const dbUrl = `postgres://u:${"p4ss"}@db`;
    const text = `key=${API_KEY}&pw=${ADMIN_PASSWORD} POTEMKIN{${TAG}-abc123} Authorization: Bearer abcdefghijklmnop ${dbUrl}`;
    const out = redact(text);
    expect(out).not.toContain(API_KEY);
    expect(out).not.toContain(ADMIN_PASSWORD);
    expect(out).not.toContain("POTEMKIN{");
    expect(out).not.toContain("abcdefghijklmnop");
    expect(out).not.toContain("p4ss");
    expect(out).toContain("[honeytoken: api key]");
    expect(out).toContain("[honeytoken: admin password]");
  });

  it("removes a token cut off by an earlier truncation and clips long text", () => {
    expect(redact(`used in GET /x?k=${API_KEY.slice(0, 30)}`)).toBe("used in GET /x?k=[honeytoken: cut]");
    expect(clip("a".repeat(500), 10)).toBe(`${"a".repeat(9)}…`);
  });
});
