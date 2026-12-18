import { readFileSync } from "node:fs";
import { bindings, defineConfig, defineWorker, exports } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

/**
 * The Worker's typed configuration (cf CLI + Cloudflare Vite plugin v2).
 * Docs: https://developers.cloudflare.com/cf/projects/cloudflare-config/ (read 2026-12-18)
 *
 * Potemkin (cursor/01-skeleton.md step 0): the Worker stays `vienna-hackathon` (a new name would be a
 * new Worker) and serves two hosts, routed in worker/index.ts: the console and the CTF target.
 * D1, R2 and the AI Gateway are the Vienna base's (docs/DECISIONS.md P1).
 * Hackathon mode only changes parameters, never the design.
 */
const WORKER_NAME = "vienna-hackathon";
const CONSOLE_HOST = "potemkin.shiwa.io";
const TARGET_HOST = "potemkin-ctf.shiwa.io";
/** Both are first-level subdomains of shiwa.io (D2); vienna.shiwa.io keeps pointing at the console. */
const DOMAINS = [CONSOLE_HOST, TARGET_HOST, "vienna.shiwa.io"];
/** D1 database id; setup.sh fills it in after creating the database (ids are not secrets). */
const D1_DATABASE_ID = "ed1537f5-0eb5-4366-87ca-1feb44922d06";
const D1_NAME = "vienna-hackathon-db";

/**
 * LOCAL_ONLY=1 (set when the config is evaluated): fully offline on local workerd, no Cloudflare login.
 * The AI binding is left out, because it has no local simulator and needs a remote session; the
 * Grok gateway route then reports "not configured". Used for offline checks and CI smoke tests.
 */
const localOnly = process.env.LOCAL_ONLY === "1";

/**
 * Always present: SESSION_SECRET from the base's setup.sh; the rest were generated the night before
 * into the root .dev.vars and fuji-wallets.dev.vars (never regenerated, AGENTS.md).
 */
const REQUIRED_SECRETS = [
  "CONSOLE_PASSCODE",
  "SESSION_SECRET",
  "SESSION_SALT_SECRET",
  "HONEYTOKEN_SECRET",
  "REAL_FLAG",
  "ATTACKER_RUNNER_TOKEN",
  "OPERATOR_PRIVATE_KEY",
  "CANARY_PRIVATE_KEY",
  "REPORTER_2_PRIVATE_KEY",
] as const;
/** Third-party keys; any of them may be missing (the feature that needs it then reports "not configured"). */
const OPTIONAL_SECRETS = [
  "XAI_API_KEY",
  "DAYTONA_API_KEY",
  "LANGFUSE_PUBLIC_KEY",
  "LANGFUSE_SECRET_KEY",
  "LANGFUSE_PROJECT_ID",
  "MAZED_API_KEY",
  "MAZED_SHARED_SECRET",
  "FINDINGS_MCP_TOKEN",
  // "Agents are welcome" check (DECISIONS S28): Olostep scrape API and the Apify API.
  "OLOSTEP_API_KEY",
  "APIFY_TOKEN",
] as const;

/**
 * Names (never values) of the keys that have a value in `.dev.vars`.
 * Every declared `bindings.secret()` is required at deploy ("secrets.required validates presence at
 * deployment"), so in a production build an optional key is declared only when `.dev.vars` has a
 * value for it. `cf deploy --prebuilt --secrets-file .dev.vars` then uploads exactly those, and a
 * missing third-party key never blocks a deploy. Later deploys keep secrets already set.
 * https://developers.cloudflare.com/workers/configuration/secrets/ (read 2026-12-18)
 */
function keysWithValue(): Set<string> {
  try {
    const text = readFileSync(new URL("./.dev.vars", import.meta.url), "utf8");
    const keys = new Set<string>();
    for (const line of text.split(/\r?\n/)) {
      const match = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/.exec(line);
      if (match && match[2].replace(/^["']|["']$/g, "").trim() !== "") keys.add(match[1]);
    }
    return keys;
  } catch {
    return new Set();
  }
}

export default defineConfig((ctx) => {
  const dev = ctx.mode === "development";
  const present = keysWithValue();
  const optional = Object.fromEntries(
    OPTIONAL_SECRETS.map((name) => [name, dev || present.has(name) ? bindings.secret() : undefined]),
  ) as Record<(typeof OPTIONAL_SECRETS)[number], ReturnType<typeof bindings.secret> | undefined>;
  const required = Object.fromEntries(REQUIRED_SECRETS.map((name) => [name, bindings.secret()])) as Record<
    (typeof REQUIRED_SECRETS)[number],
    ReturnType<typeof bindings.secret>
  >;

  return {
    // cfi-ops account (Shiwaforce). Not a secret; CLOUDFLARE_ACCOUNT_ID overrides it.
    accountId: "67d05e471e1ffe25b7ba89dc94d53c1e",
    worker: defineWorker({
      name: WORKER_NAME,
      // Custom Worker entry: hands requests to vinext and exports the Durable Objects.
      // https://github.com/cloudflare/vinext/blob/main/docs/getting-started/migrating-from-opennext.mdx#custom-worker-entry
      entrypoint,
      compatibilityDate: "2026-12-18",
      compatibilityFlags: ["nodejs_compat"],
      domains: DOMAINS,
      observability: { enabled: true },
      assets: {
        htmlHandling: "none",
        notFoundHandling: "none",
        runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
      },
      // Declarative Durable Object lifecycle (replaces the legacy migrations array).
      // https://developers.cloudflare.com/changelog/post/2026-06-30-declarative-do-class-exports/
      // Room stays from the base (already deployed with storage; removing a class needs care).
      exports: {
        Room: exports.durableObject({ storage: "sqlite" }),
        Session: exports.durableObject({ storage: "sqlite" }),
        Theater: exports.durableObject({ storage: "sqlite" }),
        ChainWriter: exports.durableObject({ storage: "sqlite" }),
      },
      env: {
        ASSETS: bindings.assets(),
        // No local simulator: `vite dev` calls the real AI Gateway (needs `npx cf auth login`).
        AI: localOnly ? undefined : bindings.ai({ dev: { remote: true } }),
        // Both in the EU jurisdiction. setup.sh creates them before the first deploy.
        DB: bindings.d1(D1_DATABASE_ID ? { id: D1_DATABASE_ID, name: D1_NAME } : { name: D1_NAME, jurisdiction: "eu" }),
        EVIDENCE: bindings.r2({ name: "vienna-hackathon-evidence", jurisdiction: "eu" }),
        // Workers Rate Limiting API: 60 requests / 60 s per client key. The venue shares one NATed IP,
        // so keys are per session where a session exists (lib/rate-limit.ts).
        API_RATE_LIMITER: bindings.rateLimit({ namespace: "1218", simple: { limit: 60, period: 60 } }),
        // The CTF target: keyed on the session key (acme_sid cookie or the header HMAC), never the IP.
        TARGET_RATE_LIMITER: bindings.rateLimit({ namespace: "1219", simple: { limit: 60, period: 60 } }),
        AI_GATEWAY_ID: bindings.text("vienna-hackathon"),
        // xAI model id. Grok 4.7 reasons with "high" effort by default; calls set "low" where it fits.
        GROK_MODEL: bindings.text("grok-4.7"),
        // "gateway": catalog model through AI Gateway (createAI). "byok": XAI_API_KEY through the gateway
        // binding's run(). "direct": the xAI API. /status and the console test all three (D5).
        AI_ROUTE: bindings.text("gateway"),
        LANGFUSE_BASE_URL: bindings.text("https://cloud.langfuse.com"),
        PUBLIC_ORIGIN: bindings.text(`https://${CONSOLE_HOST}`),
        // Host routing (worker/index.ts): the target host goes to the edge pipeline, the rest to vinext.
        CONSOLE_HOST: bindings.text(CONSOLE_HOST),
        TARGET_HOST: bindings.text(TARGET_HOST),
        // Avalanche Fuji (D11). EURC has 6 decimals: parseUnits(x, 6), never parseEther.
        CHAIN_ID: bindings.text("43113"),
        FUJI_RPC_URL: bindings.text("https://avalanche-fuji-c-chain-rpc.publicnode.com"),
        EURC_ADDRESS: bindings.text("0x5E44db7996c682E92a960b65AC713a54AD815c6B"),
        // Filled after task 03 deploys the contracts (ask Gyuri first).
        // Deployed to Fuji 2026-12-18 (contracts/broadcast/Deploy.s.sol/43113/run-latest.json, DECISIONS S14).
        THREAT_LEDGER_ADDRESS: bindings.text("0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E"),
        BOUNTY_VAULT_ADDRESS: bindings.text("0x80e5aad2D78827DA24c99a6529bDC03e30ab2141"),
        // Public address of the second demo reporter ("Partner company (demo)"), docs/WALLETS.md.
        REPORTER_2_ADDRESS: bindings.text("0x5e9D825bD0C4e8108DC102D16Aa700DA31481203"),
        // Parameters (ARCHITECTURE 11): hackathon values, not a weaker design.
        POOL_SIZE: bindings.text("3"),
        MAX_SHADOWS: bindings.text("6"),
        GEN_BUDGET_PER_SESSION: bindings.text("20"),
        GEN_BUDGET_PER_HOUR: bindings.text("200"),
        // Village keeper: "agent" = bounded Grok tool loop (lib/village/keeper-agent.ts) with the single
        // structured call as its fallback; "single" = only that call. Both budgets count every call.
        // Default "agent": one real local Grok 4.7 tool loop answered in ~10 s on 2026-12-18 (direct route;
        // gateway Unified Billing was temporarily unavailable from this network).
        KEEPER_MODE: bindings.text("agent"),
        // Per-session canary: 0.003 AVAX gas (wei) + 0.2 EURC bait; stop funding below the floor (EURC).
        CANARY_GAS_WEI: bindings.text("3000000000000000"),
        CANARY_BAIT_EURC: bindings.text("0.2"),
        CANARY_FLOOR_EURC: bindings.text("5"),
        BOUNTY_EURC: bindings.text("1"),
        // The public CTF opens only with the organisers' approval and Gyuri's go (AGENTS.md).
        CTF_OPEN: bindings.text("false"),
        TARPIT_MS: bindings.text("1500"),
        // Login codes (Better Auth email OTP) through Cloudflare Email Sending; shiwa.io is onboarded.
        // `vite dev` simulates the binding and prints the email to the dev log.
        // https://developers.cloudflare.com/email-service/api/send-emails/workers-api/ (read 2026-12-18)
        EMAIL: bindings.sendEmail({ allowedSenderAddresses: ["login@shiwa.io"] }),
        RATE_LIMIT_PER_MIN: bindings.text("60"),
        SANDBOX_AUTOSTOP_MIN: bindings.text("15"),
        CHAIN_POLL_MS: bindings.text("4000"),
        // A general Daytona snapshot (Node 24): the decoy is one bundled server.js uploaded at assignment
        // (spike B: the key cannot create snapshots, and none is needed).
        DAYTONA_SNAPSHOT: bindings.text("daytona-small"),
        ...required,
        ...optional,
      },
    }),
  };
});
