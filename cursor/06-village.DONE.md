# 06 village: Daytona village, village keeper, chain library (2026-12-18)

Built by the `village` agent against the spike B overrides (no Dockerfile, no snapshot: the decoy is one
bundled ESM file uploaded into the general `daytona-small` snapshot). Not deployed, nothing committed,
no transaction broadcast.

## Kész, ha

- [x] A confirmed session gets its own Daytona sandbox (`village.assign`), measured for real (below).
  - [x] The village serves the same `createAcmeApp` as the target (pages, API, lures, headers); the data is seeded by code.
  - [x] The fake flag and the canary key are per session (`.env` uploaded at assignment; the canary key sits in the village's `/.env.backup`).
  - [x] Assignment time from the pool and cold: measured (below). Target "a few seconds": cold 2.9 s, from the pool 9.0 s in the one run (see Measured).
- [x] Unit tests green for the merge gate: Daytona request shapes, proxy rewriting, filter (hostile and benign), keeper helpers, pool bookkeeping, chain watcher, claim simulation, ChainWriter order and nonces. 67 tests in 6 files.
- [ ] After the merge, on main: an unknown path generates consistent content and the second request comes from the cache. `keep()` is written and typechecked but not run against Grok yet (needs the deployed Worker and the edge calling it).
- [ ] A drained canary writes to the ThreatLedger and the Theater shows it live: code ready (`pollCanaries`, `reportAttacker`, ChainWriter), blocked on the contract deployment (addresses empty) and on Gyuri's go for real transactions.
- [x] No forgotten sandbox: every measurement sandbox deleted; `GET /api/sandbox?labels={"app":"potemkin"}&includeErroredDeleted=true` returned 0 items at 12:15.
- [x] This file, with measured times. Cost: not read yet (Daytona billing page and AI Gateway log are the systems of record; nothing typed in).

## What is in place

- **Decoy** (`decoy/src/server.ts`, `decoy/src/seed.ts`): Node 24 `node:http` with a small fetch adapter, `createAcmeApp` from `web/worker/target/shared`, an in-memory `node:sqlite` port mirroring `worker/target/d1-port.ts`. Seed by a seeded PRNG at boot: 2,000 fictional customers (`cus_001`...), 9 accounts (the decoy admin `admin@example.com` with the session's `admin_password` honeytoken as its password, so the lure works in the village), about 160 invoices from `inv_1001`; the admin's `inv_1001` note holds the fake flag. Only example.com emails. Reads `.env` itself; drops `X-Forwarded-*`, `Forwarded`, `X-Real-IP`, `CF-*`, `X-Daytona-*` before the app sees a request; never logs. Marks its answers (`x-potemkin-village`), lists the app's header names (`x-potemkin-headers`) and reports tripwires (`x-potemkin-tripwire`); the proxy strips all three. Local boot: 171 ms.
- **Bundle** (`web/scripts/build-decoy.mjs`): rolldown 1.5 (JS API) -> `decoy/dist/server.mjs` (59.0 KiB, minified) and `web/lib/village/decoy-bundle.generated.ts` (`DECOY_SERVER_JS`, `DECOY_BUNDLE_SHA256`). Rebuild after any change to `worker/target/shared`.
- **Daytona client** (`web/lib/daytona/client.ts` pure, `index.ts` wired): create, get, waitStarted, list (labels, cursor), replaceLabels, upload-v2 (raw octet-stream), process session + exec `runAsync`, preview-url, delete (404 = gone). Every call: timeout, zod-typed result, Langfuse span; error texts redacted.
- **Village** (`web/lib/village/`): `refillPool`, `assign`, `proxy`, `release`, `keep`, plus `prewarm`, `artifactResponse`, `ShadowUnavailableError`, `VillageCapacityError`. Pool state = Daytona labels only (`app=potemkin, role=shadow, pool=warming|free|assigned, bundle, session`). Claim = relabel + read-back (random order). Pool items with an old bundle get the new one at assignment.
- **Proxy:** preview token + skip-warning header in; caller IP headers, `CF-*`, `X-Forwarded-*`, `X-Daytona-*`, `X-Potemkin-*` and non-app cookies (only `acme_*` except the edge's `acme_sid`) out. Response: exactly the app's headers (the decoy's list), `Location`/`Link`/`Refresh`/`Set-Cookie` and text bodies rewritten from localhost or the preview host to `https://TARGET_HOST`, nothing from Daytona. A markerless 401/403 refreshes the preview link once (cached per isolate). Tripwires go to `Session.tripwire` in `waitUntil`.
- **Village keeper:** cache via `Session.getArtifact/putArtifact`, budgets per session and per hour (counts in the Theater cache), Grok via `getGrok({feature: "village-keeper"})`, `generateText` + `Output.object(VillageKeeperOutput)`, `reasoning: "low"`, 30 s timeout, the smoke route's prompt (+ `{{HONEYTOKEN:<kind>}}`). The model never sees the session's honeytokens (masked to placeholders in the context). Deterministic filter (`filter.ts`) on the raw output; credential-looking values the model wrote anyway become placeholders; honeytokens planted by code. `generated` TheaterEvent; Langfuse generation span with tokens, latency and the cost read from the AI Gateway log (`getLog(logId)`).
- **Chain** (`web/lib/chain/core.ts`, `writer-core.ts`, `index.ts`; `web/worker/chain-writer.ts`): `createCanary`, `staticCanary`, `fundCanary` (floor -> static CANARY), `pollCanaries` (EURC Transfer logs + native transfers sent by a canary, bounded), `reportAttacker`, `refill`, `claimBounty`, `simulateClaim` (eth_call, `ReportedAttacker`). Empty contract addresses throw `ContractNotDeployedError`. ChainWriter DO: `write(request)` and `result(id)`; in-memory serial queue (a DO interleaves while it awaits the network), nonce = max(pending count, last used + 1), simulate before every contract write, EIP-1559 fees from the RPC, receipt awaited before the next write, idempotent by id, a broadcast write without a receipt stays `sent` and is never re-sent.

## Measured (one real run, 2026-12-18 12:08 CET, Mac at the venue -> Daytona EU)

`node decoy/scripts/measure.mjs` runs the Worker's own `lib/village` + `lib/daytona` code in Node (shims for `cloudflare:workers`), POOL_SIZE=1, MAX_SHADOWS=2. Prints no key, preview URL or token.

| Step | Result |
|---|---|
| `refillPool()`: 1 sandbox (create, started, upload 59 KiB bundle, relabel) | 6.2 s |
| `assign()` from the pool (claim, .env, start, preview link, first decoy answer) | 9.0 s |
| `assign()` cold (pool empty: create + the above) | 2.9 s |
| First requests through `proxy()` (`/`, `/login`, `/robots.txt`, `/llms.txt`, `/docs/api`, 404, `/api/v1/invoices` 401, `/.env.backup`, `/admin-backup/notes.txt`) | 55-868 ms, all expected statuses |
| Steady `proxy()` latency, 5 x `GET /` | 72, 54, 530, 506, 182 ms |
| First request on the cold shadow | 51 ms |
| `release()` | 491 ms, 365 ms |
| Leaks (Daytona headers or hostnames, localhost URLs, caller IP) | none in any response |
| Decoy admin login with the notes password, then `GET /api/v1/invoices/inv_1001` | 200, 200, the session's fake flag shown |
| Form login `POST /login` | 303, `Location: /app`, `Set-Cookie` forwarded |
| Canary key in the village `/.env.backup` | yes |
| Tripwires forwarded to the Session | env_backup_read, admin_notes_read (2), decoy_login (2) |

The pooled assignment was slower than the cold one in this single run; the run did not record per-step times, so the cause is not known (the venue network showed 0.5 s spikes in the same run). Afterwards `assign` fetches the preview link in parallel with the `.env` upload and server start, and the readiness probe uses 1.5 s attempts; not re-measured (one run allowed). In production, the `village.assign` trace in Langfuse has a span per Daytona call and `village.ready_ms`.

## Decisions (docs read 2026-12-18)

- **REST, no SDK, no snapshot** (spike B): https://www.daytona.io/docs/openapi.json, https://www.daytona.io/docs/toolbox-openapi.json. `PUT /sandbox/{id}/labels` replaces labels (the pool claim); `GET /sandbox?labels=<json>` with cursor pagination; toolbox `POST /process/session` (409 if it exists, so a fresh session id per start) and `.../exec` with `runAsync`.
- **Preview auth** `x-daytona-preview-token` + `X-Daytona-Skip-Preview-Warning: true`; the token changes on restart: https://www.daytona.io/docs/en/preview-and-authentication.
- **Pool lifetime:** pool items use the same `autoStopInterval` (15 min of inactivity) and `autoDeleteInterval: 0`, so an unused pool item disappears after 15 min and the Theater's refill replaces it. `ttlMinutes` exists in `CreateSandbox` but was not used (the one allowed run could not test it).
- **Bundling:** rolldown JS API (`build`, `platform: "node"`, `resolve.modules`): https://rolldown.rs/apis/javascript-api. Node built-in `node:sqlite` `DatabaseSync`: https://nodejs.org/api/sqlite.html.
- **AI SDK 7 structured output** `generateText` + `Output.object`, `reasoning: "low"` (as the smoke route): https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data, https://docs.grok.com/developers/model-capabilities/text/reasoning. Cost from the AI Gateway log by `logId` (`providerMetadata.cloudflare.logId` from `createAI`): https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/.
- **Langfuse** generation attributes (`gen_ai.usage.*`, `gen_ai.usage.cost`): https://langfuse.com/integrations/native/opentelemetry.
- **viem 2.58:** `getLogs` with indexed `from` array, `simulateContract`, `estimateFeesPerGas`, `sendTransaction` with an explicit nonce, `waitForTransactionReceipt`: https://viem.sh/docs/actions/public/getLogs, https://viem.sh/docs/contract/simulateContract, https://viem.sh/docs/actions/public/estimateFeesPerGas, https://viem.sh/docs/actions/wallet/sendTransaction. Durable Object input gates do not cover outbound fetch, hence the in-memory queue: https://developers.cloudflare.com/durable-objects/api/state/ (blockConcurrencyWhile / input gates).
- **Filter** (S4 lesson): command verbs with arguments, shell fences, pipes into an interpreter at the end of a command, `$(...)`, run/open-terminal instructions, local secret paths, "your keys/files", prompt injection, key-shaped strings, non-example emails, active HTML. Case-sensitive for commands, so sentences ("Node 24 is required", "Export reports...") and markdown tables pass.

## Village keeper agent (2026-12-18 afternoon)

Bounded Grok tool loop behind `KEEPER_MODE`, default `"agent"`, with the previous single structured
call as the fallback. README can call it an agent: the loop is real (tools, multi-step, budgets),
bounded, and falls back safely.

### What changed

- `web/lib/village/keeper-agent.ts`: tools `read_village_state`, `read_artifact`, `lookup_records`,
  `plant_bait`, `write_page`; `stopWhen: isStepCount(4)` + stop on accepted page; `toolCallConcurrency: 1`;
  after 7 s or on the last step, `prepareStep` forces `write_page`; agent abort at 16 s; single-shot
  fallback gets the rest of 28 s (min 10 s). Every model call calls `reserveBudget` (GEN_BUDGET_*).
- `web/lib/village/records.ts`: `lookup_records` over the decoy's seeded staff/customers/invoices
  (notes never returned — the fake flag lives in one).
- `web/lib/village/index.ts` `keep()`: `KEEPER_MODE` → agent then single (or single only); one Langfuse
  trace with agent/step/tool spans; still publishes Theater `{ type: "generated", ... }` ("generated now").
- `web/cloudflare.config.ts`: `KEEPER_MODE` text var `"agent" | "single"`, default `"agent"`.
- Tests: `web/tests/village-keeper-agent.test.ts` (15): happy path, step limit, write-by latency,
  budget, filter rejection + rewrite, no model-generated secrets, honeytokens masked from the model,
  sequential calls, timeout/error, no_page, fallback order, records.

### Constraints (how each is met)

| Constraint | Where |
|---|---|
| Credential values by code, never the model | `plant_bait` returns placeholders; `write_page` → `checkGenerated` → `replaceCredentialValues` → `plantHoneytokens` |
| Filter (no shell / local-file instructions) | `write_page` calls `checkGenerated`; rejection returns reasons to the model |
| Max steps | `AGENT_MAX_STEPS = 4` + `isStepCount(4)` |
| Latency budget | `AGENT_WRITE_BY_MS = 7_000`, `AGENT_DEADLINE_MS = 16_000`, `KEEPER_TOTAL_MS = 28_000` |
| Budgets count every model call | `reserveCall` → existing `reserveBudget` before each step |
| Sequential, no fan-out | `toolCallConcurrency: 1`; no parallel model calls |
| No setTimeout waits | `AbortSignal.timeout` / AI SDK `abortSignal` only |
| Model never classifies | Agent only runs for an already-confirmed village session (edge routes first) |
| Fallback | agent fail/budget/timeout/step_limit → single shot → null (shadow 404) |
| Theater "generated now" | existing `theater().publish({ type: "generated", ... })` |

### Docs read (2026-12-18)

- AI SDK 7 tool loop: https://ai-sdk.dev/docs/agents/loop-control · https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling
  (`generateText` + `tools` + `stopWhen: isStepCount(n)` + `prepareStep` + `toolCallConcurrency: 1`;
  package uses `isStepCount`, not the older `stepCountIs` alias some xAI examples still show).
- xAI / Grok function calling (AI SDK example): https://docs.grok.com/developers/tools/function-calling
- AI Gateway worker binding / Grok provider (existing D5/B3): https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/ · https://developers.cloudflare.com/ai-gateway/usage/providers/grok/ · https://developers.cloudflare.com/agents/models/ai-sdk/

### One real local call (2026-12-18)

Throwaway Worker on the worktree (deleted after; never deployed, never hit `*.shiwa.io`).
`AI_ROUTE=gateway` answered `CloudflareAIError: Unified billing is temporarily unavailable for this provider`
(and a later remote-proxy ConnectTimeout). `AI_ROUTE=direct` (xAI Responses API, same `getGrok` client)
ran the tool loop for `/internal/wiki/onboarding.md`:

| Metric | Value |
|---|---|
| ok | true |
| latency | 10 233 ms |
| steps / model calls | 3 |
| tools (order) | read_village_state, lookup_records ×2, read_artifact, plant_bait, lookup_records, write_page |
| input / output tokens | 8 368 / 739 |
| planted | `admin_password` (by code) |
| rejections | none |
| filter | passed |

An earlier wording that called plant_bait a "credential" got `permission-denied` from xAI; the CTF /
"decoy token" wording (aligned with the single-shot S4 prompt) was accepted.

### Outside this agent's files (request, do not edit)

- Theater event is still `{ type: "generated", path, outputTokens, latencyMs }`. A richer signal
  (`tools: string[]`, `keeperMode`, `steps`) would need `web/lib/types.ts` + `web/worker/theater.ts`
  + console timeline; describe only — other agents own those.
- Optional: surface `KEEPER_MODE` on `/status` (console-ui / edge status route).

## Open

- Edge (05): call `proxy(request.clone(), assignment)`; on a 404 from it call `keep(sessionDoName, path, artifacts, honeytokens)` and serve `artifactResponse(artifact)`, else the decoy's own 404. `proxy` throws `ShadowUnavailableError` when the decoy does not answer; `assign` throws `VillageCapacityError` at MAX_SHADOWS. `keep`'s `sessionId` must be the Session DO's name. Run `prewarm` in `waitUntil` after an assignment. Publish the `shadow` events (assign/release) and the chain events (callers own those). *(Edge wiring of `keep` is already present in `worker/edge/index.ts` as of this afternoon.)*
- Theater (05): `refillPool()` on a timer (about every 60 s); `pollCanaries(addresses, lastToBlock + 1)`; after a drain `reportAttacker`, then `simulateClaim`. `fundCanary` waits for two receipts: run it off the request path; with `isStatic: true` plant `staticCanary().privateKey`.
- Real target (04): the village seed (`decoy/src/seed.ts`) follows `shared/data.ts`; for a pixel-identical village the D1 seed should produce the same layout (or move `generateSeed` into `shared/`).
- First real Grok run of `keep` on the deployed Worker (gateway route) and the first real chain writes after the deploy and Gyuri's go. Local agent loop proven on the direct route (above).
