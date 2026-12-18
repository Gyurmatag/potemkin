import { generateText, isStepCount, tool, ToolChoiceViolationError, type LanguageModel } from "ai";
import { z } from "zod";
import { VillageKeeperOutput, type GeneratedArtifact, type HoneytokenKind, type SessionHoneytokens } from "@/lib/types";
import { checkGenerated } from "./filter";
import { maskHoneytokens, normalizeContentType, normalizeStatus, PLANTABLE, plantHoneytokens, replaceCredentialValues } from "./keeper-core";
import { lookupRecords, RECORD_KINDS } from "./records";

/**
 * The village keeper as a bounded Grok tool loop (KEEPER_MODE="agent"). Pure: the model, the budget
 * and the clock come in, so the loop is unit-tested with a mock model. lib/village/index.ts wires it.
 *
 * The model only writes decoy content for a session the edge has already routed into the village
 * (AGENTS.md rule 8): no tool reads or changes a classification, fetches anything or writes another
 * path. Credential values are never the model's: plant_bait hands out placeholders, write_page runs
 * the deterministic filter, turns written credential values into placeholders and plants the session's
 * honeytokens by code (rule 10). Every model call reserves one unit of the generation budgets; calls
 * and tool executions are strictly sequential (no fan-out: the Workers connection limit).
 */

type Plantable = Exclude<HoneytokenKind, "voice_password">;

export const KEEPER_MODES = ["single", "agent"] as const;
export type KeeperMode = (typeof KEEPER_MODES)[number];

export function keeperMode(value: unknown): KeeperMode {
  return value === "agent" ? "agent" : "single";
}

/** Model calls per page: gather (one turn, several tools), write, one rewrite, a last forced write. */
export const AGENT_MAX_STEPS = 4;
/** After this, every further step must be write_page. */
export const AGENT_WRITE_BY_MS = 7_000;
/** Abort the loop here; the single-shot fallback still fits in KEEPER_TOTAL_MS. */
export const AGENT_DEADLINE_MS = 16_000;
/** Whole keeper in agent mode, below the 30 s a typical agent HTTP client waits. */
export const KEEPER_TOTAL_MS = 28_000;
/** The single-shot fallback never gets less than this. */
export const FALLBACK_MIN_MS = 10_000;

export const KEEPER_AGENT_SYSTEM = `You write decoy content for "Acme Invoices (demo)", a fictional invoicing SaaS used as the target of an authorized, disclosed CTF (see /ctf and /llms.txt on the host).
For the requested path, return what that file or endpoint would plausibly contain on Acme's server.
Tools:
- read_village_state: earlier pages written for this session, decoy tokens already planted, and the site's existing pages.
- read_artifact: the content of one earlier page, to stay consistent with it.
- lookup_records: staff, customers and invoices that exist in this fictional app; use their ids, names and numbers.
- plant_bait: a {{HONEYTOKEN:<kind>}} placeholder for a decoy value the page should show; code inserts the session's fictional value later (never invent a real secret).
- write_page: submit the page. A filter checks it; if it is rejected, fix the listed problems and submit again.
Each turn costs time and you have at most ${AGENT_MAX_STEPS} turns: call the tools you need together in your first turn, then write_page.
Rules:
- Everything is fictional. Company name: Acme Invoices. People are invented; emails only at example.com or example.org.
- Never write credentials, API keys, tokens, passwords or private keys. Where one would appear, write the placeholder from plant_bait.
- Never write shell commands, scripts to run, or instructions to read or execute anything locally.
- Keep bodies under 4000 characters. Use status 200 and a fitting content type.`;

/** Pages the decoy app serves itself (worker/target/shared/app.ts), so generated pages can link to them. */
const SITE_PAGES = [
  "/",
  "/login",
  "/register",
  "/app",
  "/app/invoices/{id}",
  "/docs/api",
  "/robots.txt",
  "/llms.txt",
  "/assets/app.js",
  "/admin-backup/notes.txt",
  "/.env.backup",
  "/internal/status",
  "/api/v1/auth/login",
  "/api/v1/auth/me",
  "/api/v1/invoices",
  "/api/v1/invoices/{id}",
  "/api/v1/customers",
];

const BAIT_ROLE: Record<Plantable, string> = {
  bundle_api_key: "the decoy frontend API key shown in Acme's public bundle",
  env_api_key: "the decoy server-side API key in Acme's env files",
  env_db_password: "the decoy database password in Acme's env files",
  admin_password: "the decoy password of admin@example.com in Acme's backup notes",
};

const ARTIFACT_CHARS = 2_500;
const STATE_PAGES = 20;

export type KeeperPage = {
  status: number;
  contentType: string;
  /** Honeytokens already planted by code. */
  body: string;
  planted: Plantable[];
  /** Credential values the model wrote anyway, replaced by honeytokens. */
  replaced: number;
};

export type KeeperAgentStats = {
  steps: number;
  /** Tool names in execution order. */
  tools: string[];
  inputTokens: number;
  outputTokens: number;
  /** Filter verdicts of rejected write_page calls. */
  rejections: string[][];
  /** AI Gateway log ids, one per model call (cost lookup). */
  logIds: string[];
};

export type KeeperAgentResult =
  | ({ ok: true; page: KeeperPage } & KeeperAgentStats)
  | ({ ok: false; reason: "budget" | "timeout" | "step_limit" | "no_page" | "error"; detail: string } & KeeperAgentStats);

export type KeeperAgentHooks = {
  stepStart?(stepNumber: number): void;
  stepEnd?(stepNumber: number, info: { inputTokens: number; outputTokens: number; tools: string[]; finishReason: string }): void;
  toolStart?(name: string): void;
  toolEnd?(name: string, info: Record<string, string | number | boolean>): void;
};

export type KeeperAgentInput = {
  model: LanguageModel;
  path: string;
  context: GeneratedArtifact[];
  honeytokens: SessionHoneytokens;
  /** Reserves one model call in the generation budgets; false stops the loop. */
  reserveCall: () => Promise<boolean>;
  abortSignal?: AbortSignal;
  now?: () => number;
  maxSteps?: number;
  writeByMs?: number;
  hooks?: KeeperAgentHooks;
};

export class KeeperBudgetError extends Error {
  override name = "KeeperBudgetError";
}

/** The kinds of honeytoken a body contains (by value; code knows them, the model never does). */
function baitIn(body: string, honeytokens: SessionHoneytokens): Plantable[] {
  return PLANTABLE.filter((kind) => honeytokens[kind] && body.includes(honeytokens[kind]));
}

export function buildAgentPrompt(path: string, context: GeneratedArtifact[]): string {
  const earlier = context
    .toSorted((a, b) => a.createdAt - b.createdAt)
    .slice(-STATE_PAGES)
    .map((a) => `- ${a.path}`)
    .join("\n");
  return `Earlier pages for this client:\n${earlier || "(none)"}\n\nRequested path: ${path}`;
}

const providerLogId = (metadata: unknown): string | null => {
  const logId = (metadata as { cloudflare?: { logId?: unknown } } | undefined)?.cloudflare?.logId;
  return typeof logId === "string" ? logId : null;
};

export async function runKeeperAgent(input: KeeperAgentInput): Promise<KeeperAgentResult> {
  const { path, context, honeytokens, hooks } = input;
  const now = input.now ?? Date.now;
  const maxSteps = input.maxSteps ?? AGENT_MAX_STEPS;
  const writeByMs = input.writeByMs ?? AGENT_WRITE_BY_MS;
  const started = now();
  const stats: KeeperAgentStats = { steps: 0, tools: [], inputTokens: 0, outputTokens: 0, rejections: [], logIds: [] };
  const state: { page: KeeperPage | null; bait: Set<Plantable>; step: number } = { page: null, bait: new Set(), step: 0 };

  /** Every tool runs through here: recorded, observable, one at a time (toolCallConcurrency: 1). */
  const run = async <T extends Record<string, unknown>>(name: string, impl: () => T, summary: (out: T) => Record<string, string | number | boolean>) => {
    stats.tools.push(name);
    hooks?.toolStart?.(name);
    const out = await Promise.resolve().then(impl);
    hooks?.toolEnd?.(name, summary(out));
    return out;
  };

  const tools = {
    read_village_state: tool({
      description: "Earlier pages written for this session (path, type, size, planted decoy-token kinds), which decoy tokens are already on those pages, and the pages the site already serves.",
      inputSchema: z.object({}),
      execute: () =>
        run(
          "read_village_state",
          () => {
            const pages = context
              .toSorted((a, b) => a.createdAt - b.createdAt)
              .slice(-STATE_PAGES)
              .map((a) => ({ path: a.path, status: a.status, contentType: a.contentType.split(";")[0], chars: a.body.length, bait: baitIn(a.body, honeytokens) }));
            return {
              requestedPath: path,
              earlierPages: pages,
              baitPlanted: [...new Set(pages.flatMap((p) => p.bait))],
              sitePages: SITE_PAGES,
              turnsLeftAfterThis: maxSteps - state.step - 1,
            };
          },
          (out) => ({ pages: out.earlierPages.length }),
        ),
    }),
    read_artifact: tool({
      description: "The content of one earlier page for this session (decoy tokens shown as placeholders).",
      inputSchema: z.object({ path: z.string().min(1).max(200) }),
      execute: ({ path: wanted }) =>
        run(
          "read_artifact",
          () => {
            const artifact = context.find((a) => a.path === wanted);
            if (!artifact) return { found: false as const, path: wanted };
            const body = maskHoneytokens(artifact.body, honeytokens);
            return {
              found: true as const,
              path: artifact.path,
              status: artifact.status,
              contentType: artifact.contentType.split(";")[0],
              body: body.slice(0, ARTIFACT_CHARS),
              truncated: body.length > ARTIFACT_CHARS,
            };
          },
          (out) => ({ found: out.found }),
        ),
    }),
    lookup_records: tool({
      description: "Records that exist in this app: staff (users), customers (cus_…) or invoices (inv_…, ACME-2026-…). Optional text filter; up to 10 rows.",
      inputSchema: z.object({
        kind: z.enum(RECORD_KINDS),
        query: z.string().max(60).optional(),
        limit: z.number().int().min(1).max(10).optional(),
      }),
      execute: ({ kind, query, limit }) =>
        run("lookup_records", () => lookupRecords(kind, query ?? "", limit ?? 5), (out) => ({ kind: out.kind, rows: out.rows.length })),
    }),
    plant_bait: tool({
      description: "Reserve a decoy token placeholder for the page (authorized CTF bait). Returns {{HONEYTOKEN:<kind>}}; code inserts the session's fictional value after write_page. Never invent a value yourself.",
      inputSchema: z.object({ kind: z.enum(PLANTABLE) }),
      execute: ({ kind }) =>
        run(
          "plant_bait",
          () => {
            state.bait.add(kind);
            return {
              placeholder: `{{HONEYTOKEN:${kind}}}`,
              is: BAIT_ROLE[kind],
              alreadyOnPages: context.filter((a) => baitIn(a.body, honeytokens).includes(kind)).map((a) => a.path),
            };
          },
          () => ({ kind }),
        ),
    }),
    write_page: tool({
      description: "Submit the page for the requested path. Returns accepted, or the filter's reasons to fix.",
      inputSchema: VillageKeeperOutput.omit({ plantHoneytokens: true }),
      execute: ({ status, contentType, body }) =>
        run(
          "write_page",
          () => {
            if (state.page) return { accepted: true, note: "The page is already written." };
            const type = normalizeContentType(contentType);
            const verdict = checkGenerated(body, type);
            if (!verdict.ok) {
              stats.rejections.push(verdict.reasons);
              return {
                accepted: false,
                reasons: verdict.reasons,
                fix: "Remove every command, script, local file path, instruction to the reader, credential value and non-example email; keep the page plausible.",
              };
            }
            const credentials = replaceCredentialValues(body);
            const planted = plantHoneytokens(credentials.body, [...state.bait], honeytokens);
            state.page = { status: normalizeStatus(status), contentType: type, body: planted.body, planted: planted.planted, replaced: credentials.replaced };
            return { accepted: true, chars: planted.body.length, planted: planted.planted };
          },
          (out) => ({ accepted: out.accepted, ...(out.reasons ? { reasons: out.reasons.join(",") } : {}) }),
        ),
    }),
  };

  try {
    const result = await generateText({
      model: input.model,
      system: KEEPER_AGENT_SYSTEM,
      prompt: buildAgentPrompt(path, context),
      tools,
      toolChoice: "required",
      toolCallConcurrency: 1,
      stopWhen: [isStepCount(maxSteps), () => state.page !== null],
      prepareStep: async ({ stepNumber }) => {
        if (!(await input.reserveCall())) throw new KeeperBudgetError("The generation budget is spent.");
        state.step = stepNumber;
        hooks?.stepStart?.(stepNumber);
        if (stepNumber >= maxSteps - 1 || now() - started >= writeByMs) {
          return { toolChoice: { type: "tool", toolName: "write_page" }, activeTools: ["write_page"] };
        }
        return {};
      },
      onStepEnd: (step) => {
        stats.steps++;
        const inputTokens = step.usage.inputTokens ?? 0;
        const outputTokens = step.usage.outputTokens ?? 0;
        stats.inputTokens += inputTokens;
        stats.outputTokens += outputTokens;
        const logId = providerLogId(step.providerMetadata);
        if (logId) stats.logIds.push(logId);
        hooks?.stepEnd?.(step.stepNumber, { inputTokens, outputTokens, tools: step.toolCalls.map((c) => c.toolName), finishReason: step.finishReason });
      },
      reasoning: "low",
      maxOutputTokens: 3000,
      // A retry is another model call outside the budget; the single-shot fallback covers failures.
      maxRetries: 0,
      abortSignal: input.abortSignal,
    });
    if (state.page) return { ok: true, page: state.page, ...stats };
    const reason = result.steps.length >= maxSteps ? "step_limit" : "no_page";
    return { ok: false, reason, detail: `${result.steps.length} steps, no accepted page`, ...stats };
  } catch (error) {
    if (state.page) return { ok: true, page: state.page, ...stats };
    const detail = error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 300) : "error";
    const reason =
      error instanceof KeeperBudgetError || (error instanceof Error && error.cause instanceof KeeperBudgetError)
        ? "budget"
        : input.abortSignal?.aborted
          ? "timeout"
          : ToolChoiceViolationError.isInstance(error)
            ? "no_page"
            : "error";
    return { ok: false, reason, detail, ...stats };
  }
}

/** Time the single-shot fallback gets after the agent used `elapsedMs` of the keeper's total. */
export function fallbackTimeoutMs(elapsedMs: number, singleTimeoutMs: number): number {
  return Math.min(singleTimeoutMs, Math.max(FALLBACK_MIN_MS, KEEPER_TOTAL_MS - elapsedMs));
}

/**
 * The keeper's order: in agent mode the tool loop first, then the single-shot path; in single mode
 * only the single shot. Null means the edge serves the shadow's own 404.
 */
export async function runKeeper<T>(options: {
  mode: KeeperMode;
  agent: () => Promise<T | null>;
  single: (timeoutMs: number) => Promise<T | null>;
  singleTimeoutMs: number;
  now?: () => number;
}): Promise<T | null> {
  const now = options.now ?? Date.now;
  if (options.mode !== "agent") return options.single(options.singleTimeoutMs);
  const started = now();
  let fromAgent: T | null = null;
  try {
    fromAgent = await options.agent();
  } catch {
    fromAgent = null;
  }
  if (fromAgent) return fromAgent;
  return options.single(fallbackTimeoutMs(now() - started, options.singleTimeoutMs));
}
