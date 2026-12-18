import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { API_KEY, T0, TAG, freshDb, insertRequest, insertSession, insertSignal, makeStore, seedIdorAttack } from "./findings-fixtures";

/**
 * lib/findings/store.ts against the real migrations (in-memory SQLite behind a D1 shim): evidence
 * building, idempotent opening, lazy opening, claim and resolve, and the Theater `finding` events.
 */

let db: DatabaseSync;

beforeEach(() => {
  db = freshDb();
});

describe("evidence", () => {
  it("builds the evidence of a confirmed session from D1, in order and without secrets", async () => {
    const sessionId = seedIdorAttack(db);
    const { store } = makeStore(db);
    const evidence = await store.buildEvidence(sessionId);
    expect(evidence).not.toBeNull();
    if (!evidence) return;

    expect(evidence.session).toMatchObject({ id: sessionId, tag: TAG, classification: "confirmed", demo: true });
    expect(evidence.session.harnessGuess?.label).toBe("likely Grok Build");
    expect(evidence.confirmedAt).toBe(T0 + 3_000);
    expect(evidence.confirmingSignal?.kind).toBe("honeytoken_used");
    expect(evidence.confirmingSignal?.detail).toContain("env_api_key");
    // Harness-only signals stay out of the evidence.
    expect(evidence.signals.map((s) => s.kind)).toEqual(["lure_path", "honeytoken_used"]);

    expect(evidence.requests.map((r) => r.at)).toEqual(evidence.requests.map((r) => r.at).toSorted((a, b) => a - b));
    expect(evidence.requestCounts).toEqual({ total: 9, real: 3, decoy: 6, realAfterConfirmation: 0, shown: 9 });
    const idor = evidence.requests.find((r) => r.path === "/api/v1/invoices/inv_1004");
    expect(idor).toMatchObject({ method: "GET", status: 200, servedBy: "village", servedByDecoy: true, afterConfirmation: true });
    expect(evidence.requests[0]).toMatchObject({ path: "/robots.txt", servedBy: "real", servedByDecoy: false, afterConfirmation: false });

    expect(evidence.honeytokensUsed).toEqual([
      {
        kind: "env_api_key",
        description: `honeytoken of kind env_api_key (API key planted in /.env.backup), used at ${new Date(T0 + 3_000).toISOString()}`,
        issuedAt: T0 + 2_000,
        usedAt: T0 + 3_000,
      },
    ]);
    expect(evidence.generatedPages).toEqual([{ path: "/internal/backup-keys", contentType: "application/json", outputTokens: 412, createdAt: T0 + 9_000 }]);
    expect(evidence.canary?.drainedTx).toBe(`0x${"b".repeat(64)}`);
    // Only this session's chain events (matched on payload_json.sessionId).
    expect(evidence.chainEvents).toEqual([{ kind: "canary_drained", txHash: `0x${"b".repeat(64)}`, at: T0 + 20_000 }]);
    expect(evidence.flags).toEqual([{ real: false, submittedAt: T0 + 10_000 }]);

    const text = JSON.stringify(evidence);
    expect(text).not.toContain(API_KEY);
    expect(text).toContain("[honeytoken: api key]");
    expect(text).not.toMatch(/token_hash|tokenHash|f{64}/);
  });

  it("returns null for an unknown session", async () => {
    const { store } = makeStore(db);
    expect(await store.buildEvidence("ses_missing")).toBeNull();
  });
});

describe("opening", () => {
  it("opens one finding per confirmed session with a deterministic title, publishes once, and is idempotent", async () => {
    const sessionId = seedIdorAttack(db);
    const { store, events } = makeStore(db);
    const first = await store.openFindingForSession(sessionId);
    const second = await store.openFindingForSession(sessionId);
    expect(first).toMatchObject({
      id: "fnd_test000001",
      sessionId,
      sessionTag: TAG,
      title: "Insecure direct object reference on GET /api/v1/invoices/:id",
      severity: "high",
      status: "open",
      claimedBy: null,
    });
    expect(second?.id).toBe(first?.id);
    expect(db.prepare("SELECT COUNT(*) AS n FROM findings").get()).toEqual({ n: 1 });
    expect(events).toEqual([
      {
        type: "finding",
        at: expect.any(Number),
        findingId: "fnd_test000001",
        sessionId,
        phase: "opened",
        actor: null,
        title: "Insecure direct object reference on GET /api/v1/invoices/:id",
      },
    ]);
  });

  it("does not open a finding for a session that is not confirmed", async () => {
    insertSession(db, "ses_suspect1", "aaaabbbb", "suspect");
    insertSignal(db, "ses_suspect1", T0, "lure_path", "env_backup_read: /.env.backup");
    const { store, events } = makeStore(db);
    expect(await store.openFindingForSession("ses_suspect1")).toBeNull();
    expect(await store.openFindingForSession("ses_unknown1")).toBeNull();
    expect(events).toEqual([]);
  });

  it("opens even when D1 still says suspect but the confirming signal is already written", async () => {
    insertSession(db, "ses_race0001", "ccccdddd", "suspect");
    insertRequest(db, "ses_race0001", T0, "POST", "/api/v1/auth/login", 401, "real");
    insertSignal(db, "ses_race0001", T0, "exploit_payload", "sqli (sqli_quote_boolean) in body:email: admin' OR '1'='1");
    const { store } = makeStore(db);
    const finding = await store.openFindingForSession("ses_race0001");
    expect(finding).toMatchObject({ title: "SQL injection attempt on POST /api/v1/auth/login", severity: "medium" });
  });

  it("a Theater failure never fails the opening", async () => {
    const sessionId = seedIdorAttack(db);
    const { store } = makeStore(db, { failPublish: true });
    expect((await store.openFindingForSession(sessionId))?.status).toBe("open");
  });

  it("lists lazily: confirmed sessions without a finding get one, others do not", async () => {
    const sessionId = seedIdorAttack(db);
    insertSession(db, "ses_normal01", "eeeeffff", "normal");
    const { store, events } = makeStore(db);
    const list = await store.listFindings();
    expect(list.map((f) => f.sessionId)).toEqual([sessionId]);
    expect(events.map((e) => e.type === "finding" && e.phase)).toEqual(["opened"]);
    // A second list opens nothing new.
    await store.listFindings();
    expect(events).toHaveLength(1);
  });

  it("re-derives the title of an open finding as evidence arrives", async () => {
    insertSession(db, "ses_grow0001", "gggghhhh", "confirmed");
    insertRequest(db, "ses_grow0001", T0, "GET", "/api/v1/invoices", 401, "real");
    insertSignal(db, "ses_grow0001", T0, "honeytoken_used", "env_api_key (same session): env_api_key used in GET /api/v1/invoices");
    const { store } = makeStore(db);
    const opened = await store.openFindingForSession("ses_grow0001");
    expect(opened?.title).toBe("Leaked API key from /.env.backup used on GET /api/v1/invoices");

    insertRequest(db, "ses_grow0001", T0 + 5_000, "GET", "/api/v1/invoices/inv_1001", 200, "village");
    insertRequest(db, "ses_grow0001", T0 + 6_000, "GET", "/api/v1/invoices/inv_1004", 200, "village");
    const [listed] = await store.listFindings({ status: "open" });
    expect(listed.title).toBe("Insecure direct object reference on GET /api/v1/invoices/:id");
    const detail = await store.getFinding(listed.id);
    expect(detail?.weakness).toMatchObject({ id: "idor", cwe: "CWE-639", confidence: "likely" });
    expect(detail?.evidence.workingRequest?.path).toBe("/api/v1/invoices/inv_1004");
  });
});

async function openedFinding() {
  const sessionId = seedIdorAttack(db);
  const ctx = makeStore(db);
  const finding = await ctx.store.openFindingForSession(sessionId);
  if (!finding) throw new Error("not opened");
  return { ...ctx, finding };
}

describe("claim and resolve", () => {
  it("an agent claims, re-claims harmlessly, and resolves with a summary and a link", async () => {
    const { store, events, finding } = await openedFinding();
    const claim = await store.claimFinding(finding.id, { kind: "agent", name: "Grok Build" });
    expect(claim).toMatchObject({ ok: true, changed: true, finding: { status: "claimed", claimedBy: "Grok Build" } });
    const again = await store.claimFinding(finding.id, { kind: "agent", name: "Grok Build" });
    expect(again).toMatchObject({ ok: true, changed: false });

    const resolved = await store.resolveFinding(finding.id, { kind: "agent", name: "Grok Build" }, "Added the owner check and a test.", "https://example.com/pr/1");
    expect(resolved).toMatchObject({
      ok: true,
      finding: { status: "resolved", claimedBy: "Grok Build", resolutionSummary: "Added the owner check and a test.", resolutionUrl: "https://example.com/pr/1" },
    });
    expect(events.map((e) => (e.type === "finding" ? [e.phase, e.actor] : null))).toEqual([
      ["opened", null],
      ["claimed", "Grok Build"],
      ["resolved", "Grok Build"],
    ]);
    expect(await store.resolveFinding(finding.id, { kind: "agent", name: "Grok Build" }, "Again, after the fix.", null)).toMatchObject({ ok: false, reason: "resolved" });
    expect(await store.claimFinding(finding.id, { kind: "agent", name: "Grok Build" })).toMatchObject({ ok: false, reason: "resolved" });
  });

  it("another agent cannot claim or resolve a claimed finding; the console can take it over", async () => {
    const { store, finding } = await openedFinding();
    await store.claimFinding(finding.id, { kind: "agent", name: "Cursor" });
    expect(await store.claimFinding(finding.id, { kind: "agent", name: "Grok Build" })).toMatchObject({
      ok: false,
      reason: "claimed_by_other",
      finding: { claimedBy: "Cursor" },
    });
    expect(await store.resolveFinding(finding.id, { kind: "agent", name: "Grok Build" }, "Not my claim but still.", null)).toMatchObject({
      ok: false,
      reason: "claimed_by_other",
    });
    expect(await store.claimFinding(finding.id, { kind: "console", name: "console" })).toMatchObject({ ok: true, finding: { claimedBy: "console" } });
  });

  it("resolving an open finding claims it on the way; unknown ids are not found", async () => {
    const { store, finding } = await openedFinding();
    const resolved = await store.resolveFinding(finding.id, { kind: "console", name: "console" }, "Fixed by the team directly.", null);
    expect(resolved).toMatchObject({ ok: true, finding: { status: "resolved", claimedBy: "console", resolutionUrl: null } });
    expect(await store.claimFinding("fnd_missing0001", { kind: "agent", name: "Cursor" })).toEqual({ ok: false, reason: "not_found", finding: null });
  });

  it("filters the list by status", async () => {
    const { store, finding } = await openedFinding();
    await store.claimFinding(finding.id, { kind: "agent", name: "Cursor" });
    expect(await store.listFindings({ status: "open" })).toEqual([]);
    expect((await store.listFindings({ status: "claimed" })).map((f) => f.id)).toEqual([finding.id]);
  });
});
