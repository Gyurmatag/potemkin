import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { createTagStore } from "@/lib/tag/store";
import type { TheaterEvent } from "@/lib/types";
import { d1Shim, freshDb, makeStore } from "./findings-fixtures";

/**
 * lib/tag/store.ts against the real migrations (in-memory SQLite behind the D1 shim): bait minting,
 * deterministic verdicts, honeytoken-use confirmation, self-test-header neutrality, per-site isolation and
 * ownership. Demo data only; secrets are test values.
 */

const HT_SECRET = "test-honeytoken-secret-0123456789abcdef";
const SALT_SECRET = "test-salt-secret-0123456789abcdef0123";
const DIVERT = "https://decoy.example";

function makeTagStore(db: DatabaseSync) {
  const events: TheaterEvent[] = [];
  const opened: string[] = [];
  let clock = 1_000_000;
  let ids = 0;
  const store = createTagStore({
    db: d1Shim(db),
    publish: async (event) => {
      events.push(event);
    },
    openFinding: (sessionId) => {
      opened.push(sessionId);
    },
    honeytokenSecret: HT_SECRET,
    saltSecret: SALT_SECRET,
    divertUrl: DIVERT,
    now: () => (clock += 1_000),
    newId: () => `id_${(ids += 1).toString().padStart(6, "0")}`,
  });
  return { store, events, opened };
}

let db: DatabaseSync;
beforeEach(() => {
  db = freshDb();
});

describe("tag bait minting", () => {
  it("creates a tag session + a honeytoken and streams the session (with its site) to the Theater", async () => {
    const { store, events } = makeTagStore(db);
    const bait = await store.mintBait({ site: "acme", visitorId: "v1" }, "https://potemkin.shiwa.io");

    expect(bait.token).toMatch(/^acme_live_[a-z2-7]{8}_[0-9a-f]{32}$/);
    expect(bait.honeytokenUrl).toBe(`https://potemkin.shiwa.io/t/h/${bait.token}`);
    expect(bait.robotsPath).toBe(bait.honeytokenUrl);

    const row = db.prepare("SELECT id, site, classification FROM sessions LIMIT 1").get() as { id: string; site: string; classification: string };
    expect(row.site).toBe("acme");
    expect(row.classification).toBe("normal");

    const ht = db.prepare("SELECT session_id, kind, fired_at FROM honeytokens LIMIT 1").get() as { session_id: string; kind: string; fired_at: number | null };
    expect(ht.session_id).toBe(row.id);
    expect(ht.kind).toBe("bundle_api_key");
    expect(ht.fired_at).toBeNull();

    const sessionEvent = events.find((e) => e.type === "session");
    expect(sessionEvent).toBeDefined();
    if (sessionEvent?.type === "session") expect(sessionEvent.session.site).toBe("acme");
  });

  it("keys sessions per site so two tenants with the same visitor never collide", async () => {
    const { store } = makeTagStore(db);
    const a = await store.sessionIdOf("acme", "v1");
    const b = await store.sessionIdOf("globex", "v1");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("tag ingest verdicts (deterministic code, never a model)", () => {
  it("stays normal before any honeytoken use, whatever the client signals say", async () => {
    const { store } = makeTagStore(db);
    await store.mintBait({ site: "acme", visitorId: "v1" }, "https://x");

    const human = await store.recordIngest({ site: "acme", visitorId: "v1", ua: "Mozilla/5.0", signals: {} });
    expect(human.verdict).toBe("normal");

    const bot = await store.recordIngest({ site: "acme", visitorId: "v1", ua: "Mozilla/5.0", signals: { webdriver: true, headlessHint: true } });
    expect(bot.verdict).toBe("normal"); // automation signals feed the GUESS, never the verdict
    expect(bot.divertUrl).toBeUndefined();
  });

  it("self-test marking (demo) and automation signals never change the verdict", async () => {
    const { store } = makeTagStore(db);
    await store.mintBait({ site: "acme", visitorId: "v2" }, "https://x");
    const plain = await store.recordIngest({ site: "acme", visitorId: "v2", demo: false, signals: {} });
    const demo = await store.recordIngest({ site: "acme", visitorId: "v2", demo: true, signals: { webdriver: true } });
    expect(demo.verdict).toBe(plain.verdict);
    expect(demo.verdict).toBe("normal");
  });
});

describe("tag honeytoken-use confirmation", () => {
  it("confirms the issuing session, fires the honeytoken, opens a finding and returns the divert + fake payload", async () => {
    const { store, events, opened } = makeTagStore(db);
    const bait = await store.mintBait({ site: "acme", visitorId: "v1" }, "https://x");
    const result = await store.confirmByToken(bait.token);

    expect(result).not.toBeNull();
    if (!result) return;
    expect(result.divertUrl).toBe(DIVERT);
    expect(result.site).toBe("acme");
    expect((result.payload as { scope: string }).scope).toBe("admin");

    const row = db.prepare("SELECT classification FROM sessions LIMIT 1").get() as { classification: string };
    expect(row.classification).toBe("confirmed");
    const ht = db.prepare("SELECT fired_at FROM honeytokens LIMIT 1").get() as { fired_at: number | null };
    expect(ht.fired_at).not.toBeNull();
    expect(opened).toContain(result.sessionId);
    const signalRow = db.prepare("SELECT kind FROM signals WHERE kind = 'honeytoken_used'").get() as { kind: string } | undefined;
    expect(signalRow?.kind).toBe("honeytoken_used");

    const classified = events.find((e) => e.type === "classified");
    expect(classified?.type === "classified" && classified.from).toBe("normal");
    expect(classified?.type === "classified" && classified.to).toBe("confirmed");
    const fired = events.find((e) => e.type === "honeytoken_fired");
    expect(fired?.type === "honeytoken_fired" && fired.kind).toBe("bundle_api_key");
  });

  it("records the honeytoken_used signal once and keeps the first fire time on repeat hits", async () => {
    const { store } = makeTagStore(db);
    const bait = await store.mintBait({ site: "acme", visitorId: "v1" }, "https://x");
    const first = await store.confirmByToken(bait.token);
    expect(first).not.toBeNull();
    const firstFired = (db.prepare("SELECT fired_at FROM honeytokens LIMIT 1").get() as { fired_at: number }).fired_at;
    await store.confirmByToken(bait.token);
    await store.confirmByToken(bait.token);
    const count = db.prepare("SELECT COUNT(*) AS n FROM signals WHERE kind = 'honeytoken_used'").get() as { n: number };
    expect(count.n).toBe(1);
    const stillFired = (db.prepare("SELECT fired_at FROM honeytokens LIMIT 1").get() as { fired_at: number }).fired_at;
    expect(stillFired).toBe(firstFired);
  });

  it("writes the signal row a real finding needs, so the finding opens with a confirmedAt", async () => {
    const { store: findings } = makeStore(db);
    let clock = 2_000_000;
    let ids = 0;
    const tag = createTagStore({
      db: d1Shim(db),
      publish: async () => {},
      openFinding: (sessionId) => {
        void findings.openFindingForSession(sessionId);
      },
      honeytokenSecret: HT_SECRET,
      saltSecret: SALT_SECRET,
      divertUrl: DIVERT,
      now: () => (clock += 1_000),
      newId: () => `tag_${(ids += 1).toString().padStart(6, "0")}`,
    });
    const bait = await tag.mintBait({ site: "acme", visitorId: "v1" }, "https://x");
    const result = await tag.confirmByToken(bait.token);
    expect(result).not.toBeNull();
    if (!result) return;

    const signal = db.prepare("SELECT at FROM signals WHERE kind = 'honeytoken_used'").get() as { at: number } | undefined;
    expect(signal).toBeTruthy();

    const finding = await findings.openFindingForSession(result.sessionId);
    expect(finding).not.toBeNull();
    const evidence = await findings.buildEvidence(result.sessionId);
    expect(evidence?.confirmedAt).toBe(signal?.at);
    expect(evidence?.confirmingSignal?.kind).toBe("honeytoken_used");
  });

  it("then reports confirmed + divert on the next ingest", async () => {
    const { store } = makeTagStore(db);
    const bait = await store.mintBait({ site: "acme", visitorId: "v1" }, "https://x");
    await store.confirmByToken(bait.token);
    const after = await store.recordIngest({ site: "acme", visitorId: "v1", signals: {} });
    expect(after.verdict).toBe("confirmed");
    expect(after.divertUrl).toBe(DIVERT);
  });

  it("ignores a token that is not one of ours", async () => {
    const { store } = makeTagStore(db);
    expect(await store.confirmByToken(`acme_live_aaaaaaaa_${"0".repeat(32)}`)).toBeNull();
    expect(await store.confirmByToken("not-a-token")).toBeNull();
  });
});

describe("tag self-test probe", () => {
  it("runs the whole flow and leaves a confirmed demo session + a finding", async () => {
    const { store, opened } = makeTagStore(db);
    const result = await store.runTagSelfTest("demo");
    expect(result).not.toBeNull();
    if (!result) return;
    expect(result.divertUrl).toBe(DIVERT);
    const row = db.prepare("SELECT classification, demo, site FROM sessions WHERE id = ?").get(result.sessionId) as { classification: string; demo: number; site: string };
    expect(row.classification).toBe("confirmed");
    expect(row.demo).toBe(1);
    expect(row.site).toBe("demo");
    expect(opened).toContain(result.sessionId);
  });
});

describe("site registration + ownership", () => {
  it("registers a site to an owner and lists only that owner's sites", async () => {
    const { store } = makeTagStore(db);
    const id = await store.registerSite("https://www.acme.example.com/pricing", { ownerUserId: "operator" });
    expect(id).toBe("acme.example.com");
    const mine = await store.listSitesForOwner("operator");
    expect(mine.map((s) => s.id)).toContain("acme.example.com");
    expect(await store.listSitesForOwner("someone-else")).toHaveLength(0);
  });

  it("rejects an invalid site id", async () => {
    const { store } = makeTagStore(db);
    expect(await store.registerSite("   ", {})).toBeNull();
  });
});
