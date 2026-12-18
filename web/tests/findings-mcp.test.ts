import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { createFindingsMcpEndpoint, findingsToolHandlers } from "@/lib/findings/mcp";
import type { FindingsStore } from "@/lib/findings/store";
import { API_KEY, freshDb, makeStore, seedIdorAttack } from "./findings-fixtures";

/**
 * The findings MCP server: the tool handlers as plain functions, then the real endpoint
 * (Bearer auth, rate limit, `createMcpHandler` + MCP SDK v2) over JSON-RPC on Streamable HTTP.
 */

const TOKEN = "unit-test-findings-token-0123456789";
const ORIGIN = "https://potemkin.shiwa.io";

let db: DatabaseSync;
let store: FindingsStore;
let events: ReturnType<typeof makeStore>["events"];

beforeEach(() => {
  db = freshDb();
  seedIdorAttack(db);
  ({ store, events } = makeStore(db));
});

function text(result: { content: { type: string; text?: string }[] }): string {
  const first = result.content[0];
  return first?.type === "text" ? (first.text ?? "") : "";
}

describe("tool handlers", () => {
  it("list, get, claim and resolve a finding", async () => {
    const tools = findingsToolHandlers(() => store);
    const listed = JSON.parse(text(await tools.list_findings({}))) as { findings: { id: string; title: string }[]; count: number };
    expect(listed.count).toBe(1);
    const id = listed.findings[0].id;
    expect(listed.findings[0].title).toBe("Insecure direct object reference on GET /api/v1/invoices/:id");

    const detail = await tools.get_finding({ id });
    expect(detail.isError).toBeUndefined();
    const body = text(detail);
    expect(body).toContain("CWE-639");
    expect(body).toContain("honeytoken of kind env_api_key");
    expect(body).not.toContain(API_KEY);

    const claimed = JSON.parse(text(await tools.claim_finding({ id, agent: "Grok Build" }))) as { finding: { status: string } };
    expect(claimed.finding.status).toBe("claimed");
    const other = await tools.claim_finding({ id, agent: "Cursor" });
    expect(other.isError).toBe(true);
    expect(text(other)).toContain('claimed by "Grok Build"');

    const resolved = JSON.parse(text(await tools.resolve_finding({ id, agent: "Grok Build", summary: "Owner check added, test covers it.", url: "https://example.com/pr/7" }))) as {
      finding: { status: string; resolutionUrl: string };
    };
    expect(resolved.finding).toMatchObject({ status: "resolved", resolutionUrl: "https://example.com/pr/7" });
    expect(events.map((e) => (e.type === "finding" ? e.phase : e.type))).toEqual(["opened", "claimed", "resolved"]);
  });

  it("answers unknown ids with a tool error", async () => {
    const tools = findingsToolHandlers(() => store);
    expect((await tools.get_finding({ id: "fnd_missing0001" })).isError).toBe(true);
    expect((await tools.claim_finding({ id: "fnd_missing0001", agent: "Cursor" })).isError).toBe(true);
  });
});

/** The JSON-RPC message of a response, sent as JSON or as one SSE event. */
async function message(response: Response): Promise<{ result?: Record<string, unknown>; error?: { message: string } }> {
  const raw = await response.text();
  if ((response.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const data = raw
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .find((line) => line.startsWith("{"));
    return JSON.parse(data ?? "{}") as { result?: Record<string, unknown> };
  }
  return JSON.parse(raw) as { result?: Record<string, unknown> };
}

describe("endpoint", () => {
  const limited: string[] = [];
  let blockNext = false;
  let token: string | undefined = TOKEN;

  const endpoint = createFindingsMcpEndpoint({
    token: () => token,
    limit: async (_request, key) => {
      limited.push(key);
      if (!blockNext) return null;
      return Response.json({ error: "Too many requests." }, { status: 429 });
    },
    store: () => store,
    allowedHostnames: ["potemkin.shiwa.io", "localhost"],
  });

  beforeEach(() => {
    limited.length = 0;
    blockNext = false;
    token = TOKEN;
  });

  let rpcId = 0;
  function rpc(method: string, params: Record<string, unknown>, headers: Record<string, string> = {}) {
    return new Request(`${ORIGIN}/mcp`, {
      method: "POST",
      headers: {
        host: "potemkin.shiwa.io",
        authorization: `Bearer ${TOKEN}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: (rpcId += 1), method, params }),
    });
  }

  it("refuses requests without the right Bearer token, in constant-time compare", async () => {
    const none = await endpoint(rpc("tools/list", {}, { authorization: "" }));
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toContain("Bearer");
    expect((await endpoint(rpc("tools/list", {}, { authorization: "Bearer wrong-token" }))).status).toBe(401);
    expect((await endpoint(rpc("tools/list", {}, { authorization: `Basic ${TOKEN}` }))).status).toBe(401);
    expect(limited).toEqual([]);
  });

  it("answers 503 when the token is not configured", async () => {
    token = undefined;
    expect((await endpoint(rpc("tools/list", {}))).status).toBe(503);
  });

  it("rate limits by a key derived from the token, never the token itself", async () => {
    blockNext = true;
    expect((await endpoint(rpc("tools/list", {}))).status).toBe(429);
    expect(limited).toHaveLength(1);
    expect(limited[0]).toMatch(/^mcp:[0-9a-f]{16}$/);
    expect(limited[0]).not.toContain(TOKEN);
  });

  it("initializes and lists the four tools with defensive descriptions", async () => {
    const init = await endpoint(
      rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "unit-test", version: "1.0.0" } }),
    );
    expect(init.status).toBe(200);
    const initMessage = await message(init);
    expect(initMessage.result?.serverInfo).toMatchObject({ name: "potemkin-findings" });
    expect(String(initMessage.result?.instructions)).toContain("YOUR OWN team's web app");

    const list = await message(await endpoint(rpc("tools/list", {})));
    const tools = (list.result?.tools ?? []) as { name: string; description: string; annotations?: { readOnlyHint?: boolean } }[];
    expect(tools.map((tool) => tool.name).toSorted()).toEqual(["claim_finding", "get_finding", "list_findings", "resolve_finding"]);
    expect(tools.find((tool) => tool.name === "list_findings")?.annotations?.readOnlyHint).toBe(true);
    for (const tool of tools) expect(tool.description).toMatch(/your (own )?team/i);
  });

  it("calls the tools over JSON-RPC and validates their input", async () => {
    const listed = await message(await endpoint(rpc("tools/call", { name: "list_findings", arguments: { status: "open" } })));
    const content = (listed.result?.content ?? []) as { type: string; text: string }[];
    const { findings } = JSON.parse(content[0].text) as { findings: { id: string }[] };
    expect(findings).toHaveLength(1);

    const claim = await message(
      await endpoint(rpc("tools/call", { name: "claim_finding", arguments: { id: findings[0].id, agent: "Cursor" } })),
    );
    expect(claim.result?.isError).toBeFalsy();

    // "console" is reserved for humans in the Theater console.
    const reserved = await message(
      await endpoint(rpc("tools/call", { name: "claim_finding", arguments: { id: findings[0].id, agent: "console" } })),
    );
    expect(reserved.result?.isError === true || reserved.error !== undefined).toBe(true);

    // The fix link must be https.
    const insecure = await message(
      await endpoint(
        rpc("tools/call", { name: "resolve_finding", arguments: { id: findings[0].id, agent: "Cursor", summary: "Fixed the owner check.", url: "http://example.com/pr/1" } }),
      ),
    );
    expect(insecure.result?.isError === true || insecure.error !== undefined).toBe(true);
    expect(db.prepare("SELECT status FROM findings").get()).toEqual({ status: "claimed" });
  });

  it("rejects a foreign Host header (DNS rebinding protection)", async () => {
    const request = new Request("https://evil.example/mcp", {
      method: "POST",
      headers: { host: "evil.example", authorization: `Bearer ${TOKEN}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect((await endpoint(request)).status).toBeGreaterThanOrEqual(400);
    // Local dev: the Host header carries a port.
    const local = await endpoint(rpc("tools/list", {}, { host: "localhost:5174" }));
    expect(local.status).toBe(200);
  });
});
