import { generateText } from "ai";
import { env, exports } from "cloudflare:workers";
import { createPublicClient, erc20Abi, formatEther, formatUnits, http, isAddress, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { avalancheFuji } from "viem/chains";
import { configuredRoute, getGrok, grokModelId, type AiRoute } from "@/lib/ai/model";
import { isRequiredSecret, secret, secretPresence } from "@/lib/env";
import { startTrace } from "@/lib/obs/langfuse";
import { apifyKeyCheck } from "@/lib/welcome/apify";
import { olostepKeyCheck } from "@/lib/welcome/olostep";
import { bountyVaultAbi } from "@/lib/chain/abi/bounty-vault";
import { threatLedgerAbi } from "@/lib/chain/abi/threat-ledger";
import { CHAIN_SIGNERS } from "@/lib/types";

/**
 * Real checks against the real bindings and services (cursor/01-skeleton.md step 5). Nothing here is
 * mocked: a green row means the service answered just now. Numbers (latency, balances) are measured
 * or read from the chain, never typed in. Grok and Daytona are cached for 60 s in the Theater
 * Durable Object, so a page load never burns Grok or Daytona calls.
 */
export type CheckGroup = "platform" | "chain" | "ai" | "village" | "integrations";

export type CheckResult = {
  id: string;
  label: string;
  group?: CheckGroup;
  ok: boolean;
  /** Not configured (for example a missing optional key), as opposed to broken. */
  skipped?: boolean;
  ms?: number;
  detail: string;
  /** Served from the 60 s cache (ISO time of the real call). */
  cachedAt?: string;
};

/** Paid checks run at most once per window (a parameter). */
export const PAID_CHECK_CACHE_MS = 60_000;

async function timed(
  id: string,
  label: string,
  group: CheckGroup,
  run: () => Promise<string>,
): Promise<CheckResult> {
  const started = performance.now();
  try {
    const detail = await run();
    return { id, label, group, ok: true, ms: Math.round(performance.now() - started), detail };
  } catch (error) {
    return { id, label, group, ok: false, ms: Math.round(performance.now() - started), detail: describe(error) };
  }
}

function skipped(id: string, label: string, group: CheckGroup, detail: string): CheckResult {
  return { id, label, group, ok: true, skipped: true, detail };
}

function describe(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 300);
  return String(error).slice(0, 300);
}

/** Every check of /api/status, in display order. */
export async function allChecks(): Promise<CheckResult[]> {
  const groups = await Promise.all([platformChecks(), chainChecks(), cachedPaidChecks(), integrationChecks()]);
  return groups.flat();
}

// ---------------------------------------------------------------------------------------------
// Platform: D1, R2, Durable Objects, Langfuse
// ---------------------------------------------------------------------------------------------

export async function platformChecks(): Promise<CheckResult[]> {
  return Promise.all([
    timed("d1", "D1 database", "platform", async () => {
      const row = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
      if (row?.ok !== 1) throw new Error("Unexpected answer from D1.");
      const tables = await env.DB.prepare(
        "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name IN ('sessions', 'requests', 'honeytokens')",
      ).first<{ count: number }>();
      if (tables?.count !== 3) throw new Error("Potemkin tables missing: apply the D1 migrations.");
      return "SELECT 1 answered; Potemkin tables present.";
    }),
    timed("r2", "R2 bucket (EU)", "platform", async () => {
      const key = `health/${crypto.randomUUID()}.txt`;
      const body = `health ${new Date().toISOString()}`;
      await env.EVIDENCE.put(key, body, { httpMetadata: { contentType: "text/plain" } });
      const read = await env.EVIDENCE.get(key);
      const text = await read?.text();
      await env.EVIDENCE.delete(key);
      if (text !== body) throw new Error("The object read back differs from what was written.");
      return "Write, read and delete round trip.";
    }),
    timed("do-session", "Session Durable Object (SQLite)", "platform", async () => {
      await exports.Session.getByName("health").ping();
      return "RPC and SQLite answered.";
    }),
    timed("do-theater", "Theater Durable Object (SQLite)", "platform", async () => {
      await exports.Theater.getByName(THEATER).ping();
      const counters = await exports.Theater.getByName(THEATER).counters();
      return `RPC and SQLite answered; ${counters.sessions} session(s) today.`;
    }),
    langfuseApiCheck(),
    langfuseTraceCheck(),
  ]);
}

/** Langfuse public API (Basic auth, project id as the public key). https://langfuse.com/docs/api */
async function langfuseApiCheck(): Promise<CheckResult> {
  const publicKey = secret("LANGFUSE_PUBLIC_KEY") ?? secret("LANGFUSE_PROJECT_ID");
  const secretKey = secret("LANGFUSE_SECRET_KEY");
  if (!publicKey || !secretKey) return skipped("langfuse-api", "Langfuse API", "platform", "Keys not set.");
  return timed("langfuse-api", "Langfuse API", "platform", async () => {
    const response = await fetch(new URL("/api/public/projects", env.LANGFUSE_BASE_URL), {
      headers: { authorization: `Basic ${btoa(`${publicKey}:${secretKey}`)}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as { data?: { name?: string }[] };
    return `Keys accepted for project "${data.data?.[0]?.name ?? "unknown"}".`;
  });
}

/** One real OTLP trace through lib/obs/langfuse.ts (DECISIONS D13). */
async function langfuseTraceCheck(): Promise<CheckResult> {
  if (!secret("LANGFUSE_SECRET_KEY") || !(secret("LANGFUSE_PROJECT_ID") ?? secret("LANGFUSE_PUBLIC_KEY"))) {
    return skipped("langfuse-otlp", "Langfuse OTLP trace", "platform", "Keys not set.");
  }
  return timed("langfuse-otlp", "Langfuse OTLP trace", "platform", async () => {
    const trace = startTrace("status-check", { "langfuse.trace.tags": "health" });
    trace.span("ping").end({ "langfuse.observation.output": "ok" });
    if (!(await trace.flush())) throw new Error("The OTLP endpoint did not accept the trace.");
    return `Trace ${trace.traceId.slice(0, 8)}… accepted.`;
  });
}

// ---------------------------------------------------------------------------------------------
// Chain: Avalanche Fuji (DECISIONS D11)
// ---------------------------------------------------------------------------------------------

function fujiClient() {
  return createPublicClient({ chain: avalancheFuji, transport: http(env.FUJI_RPC_URL, { timeout: 10_000 }) });
}

export async function chainChecks(): Promise<CheckResult[]> {
  const client = fujiClient();
  return Promise.all([
    timed("fuji", "Avalanche Fuji RPC", "chain", async () => {
      const [chainId, block] = await Promise.all([client.getChainId(), client.getBlockNumber()]);
      if (String(chainId) !== env.CHAIN_ID) throw new Error(`Chain id ${chainId}, expected ${env.CHAIN_ID}.`);
      return `Chain ${chainId}, block ${block}.`;
    }),
    timed("operator-avax", "Operator AVAX (gas)", "chain", async () => {
      const { address } = await exports.ChainWriter.getByName("operator").ping();
      return avaxLine(client, address, "fund it from the Fuji faucet");
    }),
    timed("operator-eurc", "Operator EURC (canary bait, bounty)", "chain", async () => {
      const { address } = await exports.ChainWriter.getByName("operator").ping();
      return eurcLine(client, address);
    }),
    timed("canary", "Static CANARY wallet", "chain", async () => {
      const key = secret("CANARY_PRIVATE_KEY");
      if (!key) throw new Error("CANARY_PRIVATE_KEY is not set.");
      const { address } = privateKeyToAccount(key.trim() as `0x${string}`);
      const [avax, eurc] = await Promise.all([avaxLine(client, address, "top it up"), eurcLine(client, address)]);
      return `${avax} ${eurc.slice(eurc.indexOf(":") + 2)}`;
    }),
    timed("reporter-2-avax", "Reporter 2 AVAX (gas)", "chain", async () => {
      const { address } = await exports.ChainWriter.getByName("reporter-2").ping();
      return avaxLine(client, address, "send it gas from OPERATOR");
    }),
    timed("threat-ledger", "ThreatLedger contract", "chain", async () => {
      const ledger = contractAddress(env.THREAT_LEDGER_ADDRESS, "THREAT_LEDGER_ADDRESS");
      const signers = await Promise.all(CHAIN_SIGNERS.map((name) => exports.ChainWriter.getByName(name).ping()));
      const [code, ...names] = await Promise.all([
        client.getCode({ address: ledger }),
        ...signers.map(({ address }) =>
          client.readContract({ address: ledger, abi: threatLedgerAbi, functionName: "reporterName", args: [address] }),
        ),
      ]);
      if (!code || code === "0x") throw new Error(`No contract at ${short(ledger)}.`);
      const missing = signers.filter((_, i) => !names[i]);
      if (missing.length) throw new Error(`${missing.map((s) => short(s.address)).join(", ")} not registered as reporter.`);
      return `${short(ledger)}: reporters ${names.map((n) => `"${n}"`).join(", ")}.`;
    }),
    timed("bounty-vault", "BountyVault contract", "chain", async () => {
      const vault = contractAddress(env.BOUNTY_VAULT_ADDRESS, "BOUNTY_VAULT_ADDRESS");
      const ledger = contractAddress(env.THREAT_LEDGER_ADDRESS, "THREAT_LEDGER_ADDRESS");
      const reads = await Promise.all([
        client.readContract({ address: vault, abi: bountyVaultAbi, functionName: "ledger" }),
        client.readContract({ address: env.EURC_ADDRESS as Address, abi: erc20Abi, functionName: "balanceOf", args: [vault] }),
      ]);
      const [readsLedger, balance] = reads;
      if (readsLedger.toLowerCase() !== ledger.toLowerCase()) throw new Error(`Reads ledger ${short(readsLedger)}, expected ${short(ledger)}.`);
      if (balance === BigInt(0)) throw new Error(`${short(vault)} holds 0 EURC: fund it from OPERATOR.`);
      return `${short(vault)}: ${formatUnits(balance, 6)} EURC for bounties, reads ${short(ledger)}.`;
    }),
  ]);
}

async function avaxLine(client: ReturnType<typeof fujiClient>, address: Address, fix: string): Promise<string> {
  const balance = await client.getBalance({ address });
  if (balance === BigInt(0)) throw new Error(`${short(address)} has 0 AVAX: ${fix}.`);
  return `${short(address)}: ${formatEther(balance)} AVAX.`;
}

async function eurcLine(client: ReturnType<typeof fujiClient>, address: Address): Promise<string> {
  const balance = await client.readContract({
    address: env.EURC_ADDRESS as Address,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [address],
  });
  if (balance === BigInt(0)) throw new Error(`${short(address)} has 0 EURC: fund it from the Circle faucet.`);
  // EURC has 6 decimals (formatUnits(x, 6), never formatEther).
  return `${short(address)}: ${formatUnits(balance, 6)} EURC.`;
}

function contractAddress(value: string, name: string): Address {
  if (!isAddress(value)) throw new Error(`${name} is not set (deploy with contracts/script/Deploy.s.sol).`);
  return value;
}

/** The single Theater instance (also the /status cache). */
const THEATER = "main";

const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

// ---------------------------------------------------------------------------------------------
// Paid checks (Grok, Daytona), cached for PAID_CHECK_CACHE_MS in the Theater Durable Object
// ---------------------------------------------------------------------------------------------

async function cachedPaidChecks(): Promise<CheckResult[]> {
  const cache = exports.Theater.getByName(THEATER);
  const key = `paid:${configuredRoute()}`;
  try {
    const hit = (await cache.readCache(key, PAID_CHECK_CACHE_MS)) as CheckResult[] | null;
    if (hit) return hit;
  } catch {
    // A cache miss or a cache error never blocks the real checks.
  }
  const fresh = await Promise.all([aiCheck(configuredRoute()), daytonaCheck()]);
  const stamped = fresh.map((check) => ({ ...check, cachedAt: new Date().toISOString() }));
  try {
    await cache.writeCache(key, stamped);
  } catch {
    // Same: the result is still returned.
  }
  return fresh;
}

const AI_ROUTE_LABEL: Record<AiRoute, string> = {
  gateway: "Grok via AI Gateway (createAI)",
  byok: "Grok via AI Gateway (BYOK key)",
  direct: "Grok via xAI API",
};

/** One tiny real Grok call. Low reasoning effort, small output, empty text counts as a failure. */
export async function aiCheck(route: AiRoute): Promise<CheckResult> {
  const id = `ai-${route}`;
  const label = AI_ROUTE_LABEL[route];
  if (route !== "gateway" && !secret("XAI_API_KEY")) return skipped(id, label, "ai", "XAI_API_KEY not set.");
  return timed(id, label, "ai", async () => {
    const result = await generateText({
      model: await getGrok({ feature: "health", route }),
      prompt: "What is 17 + 25? Answer with the number only.",
      reasoning: "low",
      maxOutputTokens: 256,
    });
    const text = result.text.trim();
    if (!text) throw new Error(`Empty answer (finish reason: ${result.finishReason}).`);
    if (!text.includes("42")) throw new Error(`Unexpected answer "${text.slice(0, 40)}".`);
    const tokens = result.usage.totalTokens ?? 0;
    return `${grokModelId()} answered "${text.slice(0, 40)}" (${tokens} tokens).`;
  });
}

/**
 * Daytona REST: list the organization's sandboxes (DECISIONS D9). The Worker never uses the SDK.
 * https://www.daytona.io/docs/openapi.json (read 2026-12-18)
 */
async function daytonaCheck(): Promise<CheckResult> {
  const apiKey = secret("DAYTONA_API_KEY");
  if (!apiKey) return skipped("daytona", "Daytona sandboxes", "village", "DAYTONA_API_KEY not set.");
  return timed("daytona", "Daytona sandboxes", "village", async () => {
    const response = await fetch("https://app.daytona.io/api/sandbox", {
      headers: { authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as unknown;
    const items = Array.isArray(data) ? data : ((data as { items?: unknown[] }).items ?? []);
    return `Key accepted; ${items.length} sandbox(es), at most ${env.MAX_SHADOWS} shadows.`;
  });
}

// ---------------------------------------------------------------------------------------------
// Integrations without cost: Mazed Percept-1 (voice decoy over LiveKit, DECISIONS S10) and the two
// "agents are welcome" services, Olostep and Apify (DECISIONS S28). Key checks only: nothing is
// scraped and no run is started here. One after another, so this group holds one outbound connection.
// ---------------------------------------------------------------------------------------------

export async function integrationChecks(): Promise<CheckResult[]> {
  const mazed = await mazedCheck();
  const olostep = await olostepCheck();
  const apify = await apifyCheck();
  return [mazed, olostep, apify];
}

async function olostepCheck(): Promise<CheckResult> {
  const key = secret("OLOSTEP_API_KEY");
  if (!key) return skipped("olostep", "Olostep scrape API", "integrations", "OLOSTEP_API_KEY not set.");
  return timed("olostep", "Olostep scrape API", "integrations", () => olostepKeyCheck(key));
}

async function apifyCheck(): Promise<CheckResult> {
  const key = secret("APIFY_TOKEN");
  if (!key) return skipped("apify", "Apify API", "integrations", "APIFY_TOKEN not set.");
  return timed("apify", "Apify API", "integrations", () => apifyKeyCheck(key));
}

/**
 * Mazed Percept-1 (https://percept.mazed.ai, #ref-http, read 2026-12-18). `GET /v1/health` is public.
 * The key is proven without starting a session: `POST /v1/sessions` with an empty body checks the
 * bearer key first (401 `invalid_api_key` / `missing_api_key`) and only then the LiveKit fields
 * (400 `invalid_livekit_url` / `missing_fields`), so a 400 means "key accepted, nothing started".
 */
async function mazedCheck(): Promise<CheckResult> {
  const key = secret("MAZED_API_KEY");
  if (!key) return skipped("mazed", "Mazed Percept-1", "integrations", "MAZED_API_KEY not set.");
  const base = "https://percept.mazed.ai";
  return timed("mazed", "Mazed Percept-1", "integrations", async () => {
    const health = await fetch(`${base}/v1/health`, { signal: AbortSignal.timeout(8000) });
    const body = (await health.json().catch(() => null)) as { ok?: boolean; model?: string } | null;
    if (!health.ok || body?.ok !== true) throw new Error(`Health HTTP ${health.status}`);
    const probe = await fetch(`${base}/v1/sessions`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(8000),
    });
    const error = ((await probe.json().catch(() => null)) as { error?: string } | null)?.error ?? "";
    if (probe.status !== 400 || (error !== "invalid_livekit_url" && error !== "missing_fields")) {
      throw new Error(`Key check HTTP ${probe.status} ${error}`.trim());
    }
    return `${body.model ?? "percept-1"} up, key accepted (no session started).`;
  });
}

// ---------------------------------------------------------------------------------------------
// Secrets: names and set / not set only
// ---------------------------------------------------------------------------------------------

export function secretRows(): CheckResult[] {
  const presence = secretPresence();
  return Object.entries(presence).map(([name, set]) => ({
    id: `secret-${name}`,
    label: name,
    ok: set || !isRequiredSecret(name),
    skipped: !set,
    detail: set ? "Set." : isRequiredSecret(name) ? "Required, not set." : "Not set.",
  }));
}
