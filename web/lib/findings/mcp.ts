import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import { passcodeMatches } from "@/lib/session-core";
import type { FindingsStore } from "./store";
import { ActorName, FindingIdParam, FindingStatus, ResolutionSummary, ResolutionUrl, type FindingChange } from "./types";

/**
 * The findings MCP server: the team's coding agent (Grok Build, Cursor, Claude Code: any MCP client)
 * pulls findings, claims one, fixes its own repo and resolves it. Stateless Streamable HTTP with
 * `createMcpHandler` (agents/mcp/server) and an MCP SDK v2 `McpServer` (@modelcontextprotocol/server).
 * Auth: `Authorization: Bearer <FINDINGS_MCP_TOKEN>`, compared in constant time before the handler.
 * Runtime-agnostic: app/mcp/route.ts injects the token, the rate limiter and the store.
 * https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/ (read 2026-12-18)
 * node_modules/agents/docs/mcp-servers.md (agents 0.37.1, read 2026-12-18)
 */

export const MCP_ROUTE = "/mcp";
const SERVER_NAME = "potemkin-findings";
const SERVER_VERSION = "1.0.0";

export const SERVER_INSTRUCTIONS = [
  "Potemkin findings: defensive security evidence about YOUR OWN team's web app (\"Acme Invoices (demo)\").",
  "Potemkin moves confirmed attackers into a decoy copy of the app (the village) and records what they tried and which request worked there.",
  "Each finding is one confirmed attack: use it to fix the weakness in your team's repository. Nothing here attacks anything, and you never need to.",
  "Workflow: list_findings -> get_finding -> claim_finding (with your agent name) -> fix and test in your repo -> resolve_finding (summary and the link to the pull request or commit).",
  "Every step shows up live in the team's security console. Honeytokens are planted decoy credentials: evidence names their kind and time, never their value.",
].join(" ");

/** An agent name; "console" is reserved for humans acting in the Theater console. */
const AgentName = ActorName.refine((name) => !/^console\b/i.test(name), "the name \"console\" is reserved for the security console");

function json(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function failure(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

function changeResult(change: FindingChange, verb: "claim" | "resolve"): CallToolResult {
  if (change.ok) return json({ finding: change.finding, changed: change.changed });
  if (change.reason === "not_found") return failure("No finding with this id. Call list_findings for the current ids.");
  if (change.reason === "resolved") return failure(`This finding is already resolved; there is nothing to ${verb}.`);
  return failure(`This finding is claimed by "${change.finding?.claimedBy ?? "someone else"}". Pick another open finding, or ask the team in the console to hand it over.`);
}

/** The four tools as plain functions (unit-tested without a transport). */
export function findingsToolHandlers(store: () => FindingsStore) {
  return {
    async list_findings(args: { status?: z.infer<typeof FindingStatus> }): Promise<CallToolResult> {
      const findings = await store().listFindings({ status: args.status });
      return json({ findings, count: findings.length });
    },
    async get_finding(args: { id: string }): Promise<CallToolResult> {
      const finding = await store().getFinding(args.id);
      if (!finding) return failure("No finding with this id. Call list_findings for the current ids.");
      return json({ finding });
    },
    async claim_finding(args: { id: string; agent: string }): Promise<CallToolResult> {
      return changeResult(await store().claimFinding(args.id, { kind: "agent", name: args.agent }), "claim");
    },
    async resolve_finding(args: { id: string; agent: string; summary: string; url?: string }): Promise<CallToolResult> {
      return changeResult(await store().resolveFinding(args.id, { kind: "agent", name: args.agent }, args.summary, args.url ?? null), "resolve");
    },
  };
}

export function createFindingsMcpServer(store: () => FindingsStore): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: SERVER_INSTRUCTIONS });
  const tools = findingsToolHandlers(store);

  server.registerTool(
    "list_findings",
    {
      title: "List findings",
      description:
        "List the security findings about your own team's app (Acme Invoices demo), newest first: one per confirmed attack on its decoy copy, with title, severity, status and who claimed it. Read-only defensive evidence. Filter by status (open, claimed, resolved).",
      inputSchema: z.object({ status: FindingStatus.optional().describe("Only findings with this status.") }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) => tools.list_findings(args),
  );

  server.registerTool(
    "get_finding",
    {
      title: "Get a finding with its evidence",
      description:
        "Full evidence of one finding about your own team's app: the weakness (CWE, route, why, a generic fix hint), the confirming signal, the request that worked in the decoy copy, every request in order (method, path, status, served by the real app or the decoy), generated decoy pages, canary and chain events, and a submitted flag. Read-only defensive evidence for fixing your code; honeytokens appear only as their kind and time.",
      inputSchema: z.object({ id: FindingIdParam.describe("The finding id from list_findings (fnd_...).") }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) => tools.get_finding(args),
  );

  server.registerTool(
    "claim_finding",
    {
      title: "Claim a finding",
      description:
        "Claim an open finding before you start fixing it in your team's repository, so the security console shows who is working on it. Claiming again with the same agent name is harmless.",
      inputSchema: z.object({
        id: FindingIdParam.describe("The finding id (fnd_...)."),
        agent: AgentName.describe("Your agent's name as the team should see it, e.g. \"Grok Build\" or \"Cursor (Gyuri)\"."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => tools.claim_finding(args),
  );

  server.registerTool(
    "resolve_finding",
    {
      title: "Resolve a finding",
      description:
        "Mark a finding you claimed as resolved after the fix is in your team's repository: a short summary of what you changed and how you tested it, plus the URL of the pull request or commit. Resolved is final and shows up in the security console.",
      inputSchema: z.object({
        id: FindingIdParam.describe("The finding id (fnd_...)."),
        agent: AgentName.describe("The same agent name you claimed it with."),
        summary: ResolutionSummary.describe("What you changed and how you verified it (10-2000 characters)."),
        url: ResolutionUrl.optional().describe("https URL of the pull request or commit with the fix."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => tools.resolve_finding(args),
  );

  return server;
}

export type McpEndpointDeps = {
  /** FINDINGS_MCP_TOKEN (through `secret()`); undefined when it is not configured. */
  token: () => string | undefined;
  /** Rate limit by a key derived from the token; returns the 429 response or null. */
  limit: (request: Request, key: string) => Promise<Response | null>;
  store: () => FindingsStore;
  /** Host header allowlist (the console host and localhost). */
  allowedHostnames: string[];
};

async function tokenKey(token: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`potemkin:mcp-rate:${token}`)));
  return Array.from(digest.slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const NO_STORE = { "cache-control": "no-store" };

/** Bearer auth, rate limit, then the stateless MCP handler. */
export function createFindingsMcpEndpoint(deps: McpEndpointDeps): (request: Request) => Promise<Response> {
  const handler = createMcpHandler(() => createFindingsMcpServer(deps.store), {
    route: MCP_ROUTE,
    // Coding agents are not browsers: no CORS, and a present browser Origin must be localhost-class.
    corsOptions: false,
    allowedHostnames: deps.allowedHostnames,
  });
  return async (request) => {
    const expected = deps.token();
    if (!expected) return Response.json({ error: "The findings MCP token is not configured." }, { status: 503, headers: NO_STORE });
    const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
    if (!match || !(await passcodeMatches(match[1], expected))) {
      return Response.json(
        { error: "Unauthorized. Send Authorization: Bearer <FINDINGS_MCP_TOKEN>." },
        { status: 401, headers: { ...NO_STORE, "www-authenticate": 'Bearer realm="potemkin-findings"' } },
      );
    }
    const limited = await deps.limit(request, `mcp:${await tokenKey(match[1])}`);
    if (limited) return limited;
    return handler.fetch(request);
  };
}
