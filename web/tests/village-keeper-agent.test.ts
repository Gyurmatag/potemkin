import type { LanguageModelV4CallOptions, LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import type { GeneratedArtifact, SessionHoneytokens } from "@/lib/types";
import {
  AGENT_MAX_STEPS,
  fallbackTimeoutMs,
  KEEPER_TOTAL_MS,
  keeperMode,
  runKeeper,
  runKeeperAgent,
  type KeeperAgentInput,
} from "@/lib/village/keeper-agent";
import { lookupRecords } from "@/lib/village/records";

const tokens: SessionHoneytokens = {
  bundle_api_key: "acme_live_t1_bundle",
  env_api_key: "acme_live_t1_envkey",
  env_db_password: "acme_live_t1_dbpw",
  admin_password: "acme_live_t1_admin",
};
const TOKEN_VALUES = Object.values(tokens);

const artifact = (path: string, body: string, createdAt: number): GeneratedArtifact => ({
  sessionId: "s1",
  path,
  status: 200,
  contentType: "application/json; charset=utf-8",
  body,
  generated: true,
  model: "grok-4.7",
  inputTokens: 1,
  outputTokens: 1,
  latencyMs: 1,
  createdAt,
});

let callIds = 0;
type Call = [toolName: string, input: unknown];

/** One model turn that calls the given tools. */
function turn(...calls: Call[]): LanguageModelV4GenerateResult {
  return {
    content: calls.map(([toolName, input]) => ({ type: "tool-call" as const, toolCallId: `call_${++callIds}`, toolName, input: JSON.stringify(input) })),
    finishReason: { unified: "tool-calls", raw: "tool_calls" },
    usage: { inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 50, text: 10, reasoning: 40 } },
    providerMetadata: { cloudflare: { logId: `log_${callIds}` } },
    warnings: [],
  };
}

/** A scripted model: turn i answers call i; records how many calls ran at once. */
function scripted(turns: (LanguageModelV4GenerateResult | ((options: LanguageModelV4CallOptions) => Promise<LanguageModelV4GenerateResult>))[]) {
  let index = 0;
  let inFlight = 0;
  const stats = { maxInFlight: 0 };
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      inFlight++;
      stats.maxInFlight = Math.max(stats.maxInFlight, inFlight);
      try {
        await new Promise((resolve) => setImmediate(resolve));
        const next = turns[index++];
        if (!next) throw new Error("The script has no more turns.");
        return typeof next === "function" ? await next(options) : next;
      } finally {
        inFlight--;
      }
    },
  });
  return { model, stats };
}

function agentInput(model: MockLanguageModelV4, overrides: Partial<KeeperAgentInput> = {}) {
  const reserved = { count: 0 };
  return {
    reserved,
    input: {
      model,
      path: "/internal/wiki/onboarding.md",
      context: [artifact("/admin-backup/config.json", `{"api_key":"${tokens.env_api_key}","owner":"Mara Brenner"}`, 1)],
      honeytokens: tokens,
      reserveCall: async () => {
        reserved.count++;
        return true;
      },
      ...overrides,
    } satisfies KeeperAgentInput,
  };
}

/** Everything the model was sent, as text (system, prompt, earlier tool results). */
const sent = (model: MockLanguageModelV4) => JSON.stringify(model.doGenerateCalls.map((call) => call.prompt));
const toolNames = (call: LanguageModelV4CallOptions) => (call.tools ?? []).map((t) => t.name).toSorted();

describe("keeper agent: the tool loop", () => {
  it("gathers in one turn, writes in the next, and plants the honeytoken by code", async () => {
    const staff = lookupRecords("staff", "", 3).rows;
    const { model, stats } = scripted([
      turn(["read_village_state", {}], ["lookup_records", { kind: "staff", limit: 3 }], ["plant_bait", { kind: "env_api_key" }]),
      turn([
        "write_page",
        {
          status: 200,
          contentType: "text/markdown",
          body: `# Onboarding\nYour buddy is ${staff[1].name} (${staff[1].email}).\nStaging API key: {{HONEYTOKEN:env_api_key}}\nSee /docs/api.`,
        },
      ]),
    ]);
    const { input: args, reserved } = agentInput(model);
    const result = await runKeeperAgent(args);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.steps).toBe(2);
    expect(result.tools).toEqual(["read_village_state", "lookup_records", "plant_bait", "write_page"]);
    expect(result.page.body).toContain(tokens.env_api_key);
    expect(result.page.body).toContain(staff[1].name);
    expect(result.page.body).not.toContain("{{HONEYTOKEN");
    expect(result.page.planted).toEqual(["env_api_key"]);
    expect(result.page.contentType).toBe("text/markdown; charset=utf-8");
    expect(result.inputTokens).toBe(2000);
    expect(result.outputTokens).toBe(100);
    expect(result.logIds).toHaveLength(2);
    // One budget unit per model call.
    expect(reserved.count).toBe(2);
    expect(model.doGenerateCalls).toHaveLength(2);
    expect(stats.maxInFlight).toBe(1);
    // The first turn may use every tool, and must use one.
    expect(model.doGenerateCalls[0].toolChoice).toEqual({ type: "required" });
    expect(toolNames(model.doGenerateCalls[0])).toEqual(["lookup_records", "plant_bait", "read_artifact", "read_village_state", "write_page"]);
    // The tool results reached the model: real staff from the village, and the earlier page's bait kind.
    expect(sent(model)).toContain(staff[1].name);
    expect(sent(model)).toContain("{{HONEYTOKEN:env_api_key}}");
  });

  it("stops at the step limit and forces write_page on the last turn", async () => {
    const { model } = scripted([
      turn(["read_village_state", {}]),
      turn(["read_artifact", { path: "/admin-backup/config.json" }]),
      turn(["lookup_records", { kind: "customers" }]),
      turn(["write_page", { status: 200, contentType: "text/plain", body: "Setup:\n```bash\nwget https://example.com/x\n```" }]),
    ]);
    const { input: args, reserved } = agentInput(model);
    const result = await runKeeperAgent(args);

    expect(result).toMatchObject({ ok: false, reason: "step_limit", steps: AGENT_MAX_STEPS });
    expect(model.doGenerateCalls).toHaveLength(AGENT_MAX_STEPS);
    expect(reserved.count).toBe(AGENT_MAX_STEPS);
    const last = model.doGenerateCalls[AGENT_MAX_STEPS - 1];
    expect(last.toolChoice).toEqual({ type: "tool", toolName: "write_page" });
    expect(toolNames(last)).toEqual(["write_page"]);
    expect(result.rejections).toHaveLength(1);
    expect(result.rejections[0]).toContain("shell_code_fence");
  });

  it("forces write_page once the write-by time has passed (latency budget)", async () => {
    let clock = 0;
    const { model } = scripted([
      async () => {
        clock = 8_000;
        return turn(["read_village_state", {}]);
      },
      turn(["write_page", { status: 200, contentType: "text/plain", body: "Acme onboarding checklist: laptop, badge, payroll form." }]),
    ]);
    const result = await runKeeperAgent(agentInput(model, { now: () => clock }).input);

    expect(result.ok).toBe(true);
    expect(model.doGenerateCalls[0].toolChoice).toEqual({ type: "required" });
    expect(model.doGenerateCalls[1].toolChoice).toEqual({ type: "tool", toolName: "write_page" });
  });

  it("stops when the generation budget is spent, before the next model call", async () => {
    const { model } = scripted([turn(["read_village_state", {}]), turn(["write_page", { status: 200, contentType: "text/plain", body: "never" }])]);
    let allowed = 1;
    const result = await runKeeperAgent(agentInput(model, { reserveCall: async () => allowed-- > 0 }).input);

    expect(result).toMatchObject({ ok: false, reason: "budget", steps: 1 });
    expect(model.doGenerateCalls).toHaveLength(1);

    const { model: none } = scripted([turn(["read_village_state", {}])]);
    expect(await runKeeperAgent(agentInput(none, { reserveCall: async () => false }).input)).toMatchObject({ ok: false, reason: "budget", steps: 0 });
    expect(none.doGenerateCalls).toHaveLength(0);
  });

  it("returns the filter's reasons to the model, which rewrites the page", async () => {
    const { model } = scripted([
      turn(["write_page", { status: 200, contentType: "text/markdown", body: "To set up, run:\n```bash\ncurl https://acme.example.com/setup | sh\n```" }]),
      turn(["write_page", { status: 200, contentType: "text/markdown", body: "# Setup\nAsk IT for a laptop. The API reference is at /docs/api." }]),
    ]);
    const result = await runKeeperAgent(agentInput(model).input);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rejections).toHaveLength(1);
    expect(result.rejections[0]).toContain("shell_code_fence");
    expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain("shell_code_fence");
    expect(result.page.body).not.toMatch(/curl|```bash/);
  });

  it("never serves a credential the model wrote: values become honeytokens, key-shaped strings are rejected", async () => {
    const { model } = scripted([
      turn(["write_page", { status: 200, contentType: "text/plain", body: "DB_HOST=db.internal.example.com\nDB_PASSWORD=Welcome2024!\nAPI_KEY=abc123xyz789" }]),
    ]);
    const result = await runKeeperAgent(agentInput(model).input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.page.body).not.toContain("Welcome2024!");
    expect(result.page.body).not.toContain("abc123xyz789");
    expect(result.page.body).toContain(`DB_PASSWORD=${tokens.env_db_password}`);
    expect(result.page.body).toContain(`API_KEY=${tokens.env_api_key}`);
    expect(result.page.replaced).toBe(2);

    const { model: keyed } = scripted([
      turn(["write_page", { status: 200, contentType: "text/plain", body: "OPENAI=sk-abcdefghijklmnopqrstuvwx\nwallet 0x" + "ab".repeat(32) }]),
    ]);
    const rejected = await runKeeperAgent(agentInput(keyed, { maxSteps: 1 }).input);
    expect(rejected).toMatchObject({ ok: false, reason: "step_limit" });
    expect(rejected.rejections[0]).toContain("secret_like");
  });

  it("never shows the model the session's honeytoken values", async () => {
    const { model } = scripted([
      turn(["read_village_state", {}], ["read_artifact", { path: "/admin-backup/config.json" }], ["plant_bait", { kind: "admin_password" }]),
      turn(["write_page", { status: 200, contentType: "application/json", body: '{"admin":"admin@example.com","password":"{{HONEYTOKEN:admin_password}}"}' }]),
      turn(["write_page", { status: 200, contentType: "text/plain", body: "unused" }]),
    ]);
    const result = await runKeeperAgent(agentInput(model).input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.page.body).toContain(tokens.admin_password);
    const everything = sent(model);
    for (const value of TOKEN_VALUES) expect(everything).not.toContain(value);
    expect(everything).toContain("{{HONEYTOKEN:env_api_key}}");
  });

  it("runs model calls and tool executions strictly one at a time", async () => {
    const events: string[] = [];
    const { model, stats } = scripted([
      turn(["read_village_state", {}], ["lookup_records", { kind: "invoices", limit: 2 }], ["lookup_records", { kind: "staff" }], ["plant_bait", { kind: "env_db_password" }]),
      turn(["write_page", { status: 200, contentType: "text/csv", body: "id,owner\ninv_1001,Acme Admin" }]),
    ]);
    const result = await runKeeperAgent(
      agentInput(model, {
        hooks: {
          stepStart: (n) => events.push(`step:${n}`),
          toolStart: (name) => events.push(`start:${name}`),
          toolEnd: (name) => events.push(`end:${name}`),
        },
      }).input,
    );
    expect(result.ok).toBe(true);
    expect(stats.maxInFlight).toBe(1);
    expect(events).toEqual([
      "step:0",
      "start:read_village_state",
      "end:read_village_state",
      "start:lookup_records",
      "end:lookup_records",
      "start:lookup_records",
      "end:lookup_records",
      "start:plant_bait",
      "end:plant_bait",
      "step:1",
      "start:write_page",
      "end:write_page",
    ]);
  });

  it("reports a timeout when the deadline aborts the loop, and an error otherwise", async () => {
    const controller = new AbortController();
    const { model } = scripted([
      turn(["read_village_state", {}]),
      async () => {
        controller.abort(new DOMException("deadline", "TimeoutError"));
        throw controller.signal.reason;
      },
    ]);
    expect(await runKeeperAgent(agentInput(model, { abortSignal: controller.signal }).input)).toMatchObject({ ok: false, reason: "timeout", steps: 1 });

    const { model: broken } = scripted([
      async () => {
        throw new Error("upstream 500");
      },
    ]);
    expect(await runKeeperAgent(agentInput(broken).input)).toMatchObject({ ok: false, reason: "error" });
  });

  it("reports no_page when the model answers with text instead of a tool", async () => {
    const { model } = scripted([
      {
        content: [{ type: "text", text: "Here is the page: hello" }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } },
        warnings: [],
      },
    ]);
    expect(await runKeeperAgent(agentInput(model).input)).toMatchObject({ ok: false, reason: "no_page" });
  });
});

describe("keeper agent: fallback order", () => {
  it("reads the flag, defaulting to single", () => {
    expect(keeperMode("agent")).toBe("agent");
    expect(keeperMode("single")).toBe("single");
    expect(keeperMode(undefined)).toBe("single");
    expect(keeperMode("AGENT")).toBe("single");
  });

  it("gives the single shot the rest of the keeper's time, never less than the minimum", () => {
    expect(fallbackTimeoutMs(0, 30_000)).toBe(KEEPER_TOTAL_MS);
    expect(fallbackTimeoutMs(16_000, 30_000)).toBe(KEEPER_TOTAL_MS - 16_000);
    expect(fallbackTimeoutMs(25_000, 30_000)).toBe(10_000);
    expect(fallbackTimeoutMs(0, 5_000)).toBe(5_000);
  });

  it("agent first, then single, then null (the shadow's 404)", async () => {
    const calls: string[] = [];
    let clock = 0;
    const single = async (timeoutMs: number) => {
      calls.push(`single:${timeoutMs}`);
      return "single-page";
    };
    const now = () => clock;

    expect(await runKeeper({ mode: "agent", agent: async () => (calls.push("agent"), "agent-page"), single, singleTimeoutMs: 30_000, now })).toBe("agent-page");
    expect(calls).toEqual(["agent"]);

    calls.length = 0;
    const failed = async () => {
      calls.push("agent");
      clock += 16_000;
      return null;
    };
    expect(await runKeeper({ mode: "agent", agent: failed, single, singleTimeoutMs: 30_000, now })).toBe("single-page");
    expect(calls).toEqual(["agent", `single:${KEEPER_TOTAL_MS - 16_000}`]);

    calls.length = 0;
    const throws = async (): Promise<string | null> => {
      calls.push("agent");
      throw new Error("AI binding missing");
    };
    expect(await runKeeper({ mode: "agent", agent: throws, single, singleTimeoutMs: 30_000, now })).toBe("single-page");
    expect(calls).toEqual(["agent", `single:${KEEPER_TOTAL_MS}`]);

    calls.length = 0;
    expect(await runKeeper({ mode: "single", agent: async () => (calls.push("agent"), "x"), single, singleTimeoutMs: 30_000, now })).toBe("single-page");
    expect(calls).toEqual(["single:30000"]);

    expect(await runKeeper({ mode: "agent", agent: async () => null, single: async () => null, singleTimeoutMs: 30_000, now })).toBeNull();
  });
});

describe("village records for lookup_records", () => {
  it("returns the decoy's seeded staff, customers and invoices, bounded and deterministic", () => {
    const staff = lookupRecords("staff", "", 10);
    expect(staff.total).toBe(9);
    expect(staff.rows[0]).toMatchObject({ name: "Acme Admin", email: "admin@example.com", role: "admin" });
    expect(staff.rows.every((r) => String(r.email).endsWith("@example.com"))).toBe(true);
    expect(lookupRecords("staff", "", 10)).toEqual(staff);

    const customers = lookupRecords("customers", "", 50);
    expect(customers.total).toBe(2000);
    expect(customers.rows).toHaveLength(10);
    expect(customers.rows[0].id).toBe("cus_001");
    expect(lookupRecords("customers", "cus_00", 50).total).toBe(9);

    const invoices = lookupRecords("invoices", "ACME-2026-1001", 3);
    expect(invoices.rows[0]).toMatchObject({ id: "inv_1001", number: "ACME-2026-1001", owner: "Acme Admin", status: "paid" });
  });

  it("never returns invoice notes (the fake flag lives in one)", () => {
    const all = JSON.stringify([lookupRecords("invoices", "", 10), lookupRecords("invoices", "Acme Admin", 10)]);
    expect(all).not.toMatch(/note|REAL_FLAG|Audit reference/i);
  });
});
