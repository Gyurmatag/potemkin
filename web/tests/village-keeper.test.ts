import { describe, expect, it } from "vitest";
import type { Sandbox } from "@/lib/daytona/client";
import type { GeneratedArtifact, SessionHoneytokens } from "@/lib/types";
import { parseDotenv, renderDotenv } from "@/lib/village/dotenv";
import {
  buildKeeperPrompt,
  maskHoneytokens,
  normalizeContentType,
  normalizeKeeperPath,
  normalizeStatus,
  plantHoneytokens,
  replaceCredentialValues,
} from "@/lib/village/keeper-core";
import { claimOrder, poolView, shadowLabels, toCreate } from "@/lib/village/pool-core";

const tokens: SessionHoneytokens = {
  bundle_api_key: "acme_live_t1_bundle",
  env_api_key: "acme_live_t1_envkey",
  env_db_password: "acme_live_t1_dbpw",
  admin_password: "acme_live_t1_admin",
};

const artifact = (path: string, body: string, createdAt: number): GeneratedArtifact => ({
  sessionId: "s1",
  path,
  status: 200,
  contentType: "text/plain; charset=utf-8",
  body,
  generated: true,
  model: "grok-4.7",
  inputTokens: 1,
  outputTokens: 1,
  latencyMs: 1,
  createdAt,
});

describe("honeytokens are planted by code", () => {
  it("fills bare placeholders in the order the model listed, and tagged ones by kind", () => {
    const out = plantHoneytokens("a={{HONEYTOKEN}} b={{ HONEYTOKEN }} c={{HONEYTOKEN:admin_password}}", ["env_api_key", "env_db_password"], tokens);
    expect(out.body).toBe("a=acme_live_t1_envkey b=acme_live_t1_dbpw c=acme_live_t1_admin");
    expect(out.planted.toSorted()).toEqual(["admin_password", "env_api_key", "env_db_password"]);
  });

  it("falls back to the env API key and maps voice passwords to the admin password", () => {
    expect(plantHoneytokens("k={{HONEYTOKEN}}", [], tokens).body).toBe("k=acme_live_t1_envkey");
    expect(plantHoneytokens("k={{HONEYTOKEN}}", ["voice_password"], tokens).body).toBe("k=acme_live_t1_admin");
  });

  it("turns credential values the model wrote anyway into placeholders", () => {
    const { body, replaced } = replaceCredentialValues('DB_PASSWORD=Welcome2024!\n"api_key": "abc123xyz789"\nadmin_password: hunter22\n"password": "string"\npassword_hash: x');
    expect(replaced).toBe(3);
    expect(body).toContain("DB_PASSWORD={{HONEYTOKEN:env_db_password}}");
    expect(body).toContain('"api_key": "{{HONEYTOKEN:env_api_key}}"');
    expect(body).toContain("admin_password: {{HONEYTOKEN:admin_password}}");
    expect(body).toContain('"password": "string"');
  });

  it("never shows the model the session's honeytokens (placeholders instead)", () => {
    expect(maskHoneytokens("key acme_live_t1_envkey and acme_live_t1_admin", tokens)).toBe("key {{HONEYTOKEN:env_api_key}} and {{HONEYTOKEN:admin_password}}");
    const prompt = buildKeeperPrompt(
      "/internal/wiki/onboarding.md",
      [artifact("/b", "second acme_live_t1_dbpw", 2), artifact("/a", "first", 1)],
      tokens,
    );
    expect(prompt).not.toContain("acme_live_");
    expect(prompt.indexOf("--- /a")).toBeLessThan(prompt.indexOf("--- /b"));
    expect(prompt.endsWith("Requested path: /internal/wiki/onboarding.md")).toBe(true);
    expect(buildKeeperPrompt("/x", [], tokens)).toContain("(none)");
  });
});

describe("keeper inputs and outputs are normalized", () => {
  it("normalizes paths and refuses unusable ones", () => {
    expect(normalizeKeeperPath("/internal/payroll.csv?x=1")).toBe("/internal/payroll.csv");
    expect(normalizeKeeperPath("/a%20b")).toBe("/a b");
    expect(normalizeKeeperPath(`/${"a".repeat(250)}`)).toBeNull();
    expect(normalizeKeeperPath("/a%0Ab")).toBeNull();
  });

  it("allow-lists content types and statuses", () => {
    expect(normalizeContentType("text/csv")).toBe("text/csv; charset=utf-8");
    expect(normalizeContentType("application/x-sh")).toBe("text/plain; charset=utf-8");
    expect(normalizeContentType("application/octet-stream")).toBe("text/plain; charset=utf-8");
    expect(normalizeStatus(403)).toBe(403);
    expect(normalizeStatus(500)).toBe(200);
  });
});

describe("session .env", () => {
  const values = {
    SESSION_TAG: "t1",
    FAKE_FLAG: "POTEMKIN{t1-abc}",
    HONEYTOKENS: JSON.stringify(tokens),
    CANARY_PRIVATE_KEY: "0xkey",
    FUJI_RPC_URL: "https://api.avax-test.network/ext/bc/C/rpc",
    PUBLIC_ORIGIN: "https://potemkin-ctf.shiwa.io",
    CTF_OPEN: "false",
    AUTH_SECRET: "s",
  };

  it("round-trips through the decoy's parser", () => {
    const parsed = parseDotenv(renderDotenv(values));
    expect(parsed).toEqual(values);
    expect(JSON.parse(parsed.HONEYTOKENS)).toEqual(tokens);
  });

  it("refuses a value that could inject another key", () => {
    expect(() => renderDotenv({ ...values, FAKE_FLAG: "x\nCANARY_PRIVATE_KEY=0xother" })).toThrow(/single line/);
  });
});

const sb = (id: string, state: string, labels: Record<string, string>): Sandbox => ({ id, state, toolboxProxyUrl: "https://t.example.com/toolbox", labels });

describe("warm pool bookkeeping (Daytona labels are the system of record)", () => {
  const list = [
    sb("free-1", "started", shadowLabels("free", "b1")),
    sb("warm-1", "creating", shadowLabels("warming", "b1")),
    sb("busy-1", "started", shadowLabels("assigned", "b1", "s1")),
    sb("broken", "error", shadowLabels("free", "b1")),
    sb("gone", "destroying", shadowLabels("assigned", "b1", "s0")),
    sb("stopped", "stopped", shadowLabels("free", "b1")),
    sb("other", "started", { app: "something-else" }),
  ];

  it("classifies pool items", () => {
    const view = poolView(list);
    expect(view.free.map((s) => s.id)).toEqual(["free-1"]);
    expect(view.warming.map((s) => s.id)).toEqual(["warm-1"]);
    expect(view.assigned.map((s) => s.id)).toEqual(["busy-1"]);
    expect(view.dead.map((s) => s.id)).toEqual(["broken"]);
    expect(view.live.map((s) => s.id)).toEqual(["free-1", "warm-1", "busy-1"]);
  });

  it("tops up to POOL_SIZE and never above MAX_SHADOWS", () => {
    const view = poolView(list);
    expect(toCreate(view, 3, 6)).toBe(1);
    expect(toCreate(view, 5, 4)).toBe(1);
    expect(toCreate(view, 3, 3)).toBe(0);
    expect(toCreate(view, 1, 6)).toBe(0);
  });

  it("claims in random order without losing items", () => {
    const free = [sb("a", "started", {}), sb("b", "started", {}), sb("c", "started", {})];
    expect(claimOrder(free, () => 0).map((s) => s.id).toSorted()).toEqual(["a", "b", "c"]);
  });
});
