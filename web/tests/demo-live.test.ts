import { describe, expect, it } from "vitest";
import { buildDemoLaunch, redactSecrets, toDemoSession } from "@/lib/demo/live";
import type { AttackerRunRecord, SessionDetailResponse } from "@/lib/types";

/** The public demo feed's pure mappers (lib/demo/live.ts): redaction (security-critical), the sanitized
 * session mapping and the launch card. */

const HONEYTOKEN = `acme_live_kqxzq2ab_${"0123456789abcdef".repeat(2)}`;

describe("redactSecrets", () => {
  it("strips every planted honeytoken shape", () => {
    expect(redactSecrets(`key ${HONEYTOKEN} here`)).toBe("key acme_live_*** here");
    expect(redactSecrets("db pg-kqxzq2ab-0123456789abcdef0123 end")).toBe("db pg-*** end");
    expect(redactSecrets("admin Acme-kqxzq2ab-0123456789ab end")).toBe("admin Acme-*** end");
    expect(redactSecrets("voice call-kqxzq2ab-012345 end")).toBe("voice call-*** end");
  });
  it("strips the token in a /t/h path, secret query params and a flag literal", () => {
    expect(redactSecrets(`/t/h/${HONEYTOKEN}`)).toBe("/t/h/***");
    expect(redactSecrets("GET /api/v1/invoices?api_key=super-secret-value")).toBe("GET /api/v1/invoices?api_key=***");
    expect(redactSecrets("/x?token=abc&flag=potemkin{real}")).toBe("/x?token=***&flag=***");
    expect(redactSecrets("submitted potemkin{the-real-flag}")).toBe("submitted potemkin{***}");
  });
  it("leaves ordinary text untouched", () => {
    expect(redactSecrets("GET /robots.txt 200 village")).toBe("GET /robots.txt 200 village");
  });
});

function detail(overrides: Partial<SessionDetailResponse> = {}): SessionDetailResponse {
  const requests = Array.from({ length: 45 }, (_, i) => ({
    at: i + 1,
    method: "GET",
    path: i === 39 ? `/t/h/${HONEYTOKEN}` : `/p/${i}`,
    status: 200,
    servedBy: (i >= 30 ? "village" : "real") as "real" | "village" | "generated",
    latencyMs: 5,
  }));
  return {
    session: {
      id: "s1",
      tag: "kqxzq2ab",
      classification: "confirmed",
      harnessGuess: null,
      firstSeen: 1_000,
      lastSeen: 9_000,
      shadowId: "shadow-1",
      canaryAddress: "0x1111111111111111111111111111111111111111",
      demo: true,
      site: null,
    },
    requests,
    signals: [
      { at: 2_000, kind: "lure_path", detail: "env_backup_read: /.env.backup" },
      { at: 2_500, kind: "lure_path", detail: `bundle key ${HONEYTOKEN}` },
      { at: 3_000, kind: "honeytoken_used", detail: `env_api_key used in GET /api/v1/invoices?api_key=${HONEYTOKEN}` },
    ],
    honeytokens: [],
    artifacts: [{ path: "/internal/backup-keys", contentType: "application/json", generated: true, outputTokens: 42, createdAt: 5_000 }],
    canary: {
      sessionId: "s1",
      address: "0x1111111111111111111111111111111111111111",
      isStatic: false,
      fundedTx: "0xfund",
      drainedTx: `0x${"d".repeat(64)}`,
      attackerAddress: "0x2222222222222222222222222222222222222222",
    },
    calls: [],
    ...overrides,
  };
}

describe("toDemoSession", () => {
  const chain = [
    { kind: "canary_drained", txHash: `0x${"d".repeat(64)}`, at: 6_000 },
    { kind: "attacker_reported", txHash: `0x${"r".repeat(64)}`, at: 7_000 },
  ];

  it("maps the flags and the on-chain report tx", () => {
    const s = toDemoSession(detail(), chain);
    expect(s).toMatchObject({ tag: "kqxzq2ab", classification: "confirmed", inVillage: true, canaryDrained: true, reported: true });
    expect(s.chainTx).toBe(`0x${"r".repeat(64)}`); // report tx preferred over drain tx
  });

  it("builds an ordered timeline and never leaks a secret in a step reason", () => {
    const s = toDemoSession(detail(), chain);
    expect(s.steps.map((x) => x.at)).toEqual(s.steps.map((x) => x.at).toSorted((a, b) => a - b));
    expect(s.steps.map((x) => x.kind)).toEqual(expect.arrayContaining(["lure_path", "honeytoken_used", "moved_to_village", "page_generated", "canary_drained", "attacker_reported"]));
    const joined = JSON.stringify(s.steps);
    expect(joined).not.toContain(HONEYTOKEN);
    expect(joined).toContain("acme_live_***");
  });

  it("returns the last 40 requests oldest-first, with token paths redacted", () => {
    const s = toDemoSession(detail(), chain);
    expect(s.requests).toHaveLength(40);
    expect(s.requests.map((r) => r.at)).toEqual(s.requests.map((r) => r.at).toSorted((a, b) => a - b));
    expect(s.requests[0].at).toBe(6); // 45 total, last 40 start at 6
    expect(JSON.stringify(s.requests)).not.toContain(HONEYTOKEN);
    expect(s.requests.some((r) => r.path === "/t/h/***")).toBe(true);
  });

  it("drops the village/canary/report steps when they did not happen", () => {
    const s = toDemoSession(detail({ session: { ...detail().session, shadowId: null, classification: "suspect" }, canary: null }), []);
    expect(s.inVillage).toBe(false);
    expect(s.canaryDrained).toBe(false);
    expect(s.reported).toBe(false);
    expect(s.chainTx).toBeNull();
    expect(s.steps.map((x) => x.kind)).not.toContain("moved_to_village");
    expect(s.steps.map((x) => x.kind)).not.toContain("attacker_reported");
  });
});

describe("buildDemoLaunch", () => {
  const run: AttackerRunRecord = {
    launchId: "L1",
    state: "done",
    requestedAt: 100,
    startedAt: 200,
    finishedAt: 300,
    outcome: "reported",
    usage: {
      model: "gpt-oss-120b",
      inputTokens: 10,
      outputTokens: 20,
      reasoningTokens: 0,
      cachedInputTokens: 0,
      costUsdTicks: null,
      steps: 5,
      httpRequests: 4,
      wallMs: 1_000,
      outcome: "reported",
      sessionTag: "kqxzq2ab",
    },
  };

  it("adds the model that actually ran and carries the usage", () => {
    const launch = buildDemoLaunch(run);
    expect(launch).not.toBeNull();
    expect(launch?.model).toBe("gpt-oss-120b");
    expect(launch?.state).toBe("done");
    expect(launch?.usage?.steps).toBe(5);
  });

  it("is null when there is no run", () => {
    expect(buildDemoLaunch(null)).toBeNull();
  });
});
