# Potemkin architecture

Read with `AGENTS.md` and `docs/DECISIONS.md`. External API details were checked on 2026-12-18; if a doc differs when you build, the doc wins, so update DECISIONS.

## 0. Overview

The same diagram is in the root [README.md](../README.md#architecture), next to a sequence diagram of one attack end to end. This file is the longer reference behind them.

```mermaid
flowchart TB
    subgraph arrivals["Who arrives"]
        people["People and well-behaved agents"]
        hostile["Attacking AI agent"]
        selftest["Our self-test attacker, Grok or gpt-oss-120b"]
        welcomeSvc["Olostep and Apify, agents-are-welcome check"]
        tagsite["Customer page with tag.js"]
        voiceCaller["AI voice caller"]
    end

    subgraph worker["Cloudflare Worker, one deployment routed by host"]
        edgeP["Edge pipeline: session key, rate limit, deterministic classifier"]
        sessionDO["Session DO: verdict, honeytokens, canary"]
        target["Real app: Acme Invoices"]
        proxy["Village proxy"]
        keeper["Village keeper agent"]
        tagapi["Tag endpoints"]
        voiceapi["Voice event API"]
        theater["Theater DO: live feed, chain watcher"]
        writer["ChainWriter DO: signs transactions"]
        mcp["Findings MCP server"]
        consoleUI["Console: Theater, Findings, Ledger, Status, Sites, Settings"]
        demo["Public demo page"]
    end

    subgraph daytona["Daytona, one sandbox per confirmed attacker"]
        decoy["Decoy copy of the app, fake data, canary key"]
    end

    subgraph models["Models"]
        gateway["Cloudflare AI Gateway"]
        grok["xAI Grok, hosted key or BYOK"]
    end

    subgraph voicelane["Voice decoy"]
        room["LiveKit room"]
        percept["Mazed Percept-1 help desk, voice worker"]
    end

    subgraph fuji["Avalanche Fuji, chain 43113"]
        canary["Canary wallet per session"]
        ledger["ThreatLedger"]
        vault["BountyVault"]
    end

    subgraph stores["Supporting stores"]
        d1[("D1")]
        r2[("R2")]
        langfuse["Langfuse traces"]
    end

    coder["Team's coding agent"]

    people --> edgeP
    hostile --> edgeP
    selftest -->|"only our own target"| edgeP
    welcomeSvc -->|"one fetch each"| edgeP
    tagsite -->|"bait and signals"| tagapi
    voiceCaller --> room
    percept --- room

    edgeP -->|"observe"| sessionDO
    edgeP -->|"normal or suspect"| target
    edgeP -->|"confirmed"| proxy
    proxy --> decoy
    proxy -->|"page the decoy lacks"| keeper
    keeper --> gateway
    gateway --> grok

    sessionDO -->|"assign sandbox, upload session env"| decoy
    sessionDO -->|"fund canary"| writer
    writer --> canary
    hostile -.->|"drains the planted key"| canary
    theater -->|"watch transfers"| canary
    theater -->|"report drainer"| writer
    writer -->|"report"| ledger
    vault -.->|"isReported"| ledger

    sessionDO -->|"events"| theater
    tagapi --> theater
    percept -->|"call steps"| voiceapi
    voiceapi -->|"voice honeytoken"| d1
    voiceapi --> theater
    voiceCaller -.->|"replays the voice token on the web"| edgeP
    theater -->|"WebSocket"| consoleUI
    theater -->|"latest real run"| demo
    consoleUI -.->|"operator starts check"| welcomeSvc
    selftest -.->|"polls for launches"| consoleUI

    sessionDO -->|"finding at confirmation"| d1
    coder -->|"list, claim, resolve"| mcp
    mcp --> d1
    sessionDO -.-> langfuse
    keeper -.-> langfuse
    consoleUI -.->|"status round trip"| r2
```

Solid arrows are the request and data paths; dotted arrows are reads, side effects and operator actions. Code paths for each box are in section 1.

## 1. Repository layout (monorepo, root = `~/Desktop/potemkin`)

```
potemkin/
  AGENTS.md  STATUS.md  .cursor/  .github/workflows/
  brief/ design/ docs/ cursor/
  web/                       vinext app on Cloudflare Workers (console + target, host-routed)
    cloudflare.config.ts     domains: potemkin.shiwa.io (console), potemkin-ctf.shiwa.io (target)
    worker/index.ts          host router: target host -> edge pipeline, else vinext
    worker/target/           Hono app: the real "Acme Invoices (demo)" target + CTF pages; shared/ = pages, API, lures (reused by the village)
    worker/edge/             session keying, rate limit, classifier, exploit rules, honeytokens (proxy and generation live in lib/village, lib/ai)
    worker/session.ts        Session Durable Object (one per client session)
    worker/theater.ts        Theater Durable Object (global aggregator, broadcasts to the console, launch queue, chain watcher, pool refill)
    worker/chain-writer.ts   ChainWriter DO (serialized transactions per key)
    app/                     console pages (Theater, sessions, findings, ledger, status, onboarding = Sites, settings, demo, login, signup),
                             api routes, mcp/ (findings MCP server), tag.js and t/ (one-line tag), demo-site (plain page carrying the tag)
    lib/                     ai (Grok routes), daytona (REST), village (pool, assign, proxy, keeper), chain (viem, watcher), findings,
                             attacker (launch queue, usage), tag (sites, bait, voice events), keys (BYOK envelope), auth.ts and email/ (Better Auth codes),
                             welcome (Olostep, Apify), demo (public live view), obs (Langfuse OTLP), types
    db/                      D1 schema (schema.ts, auth-schema.ts, keys-schema.ts)
  decoy/                     the village app for Node: src/server.ts + src/seed.ts, bundled into one file by web/scripts/build-decoy.mjs (no Dockerfile, no package.json)
  attacker/                  our defensive self-test harness, loop runner, Grok Build container and local models (section 8)
  contracts/                 Foundry: ThreatLedger.sol, BountyVault.sol, tests, deploy script, broadcast log
  voice/                     voice help-desk decoy (Python, uv; Mazed Percept-1 in a LiveKit room), section 7
  spikes/                    feasibility spikes (b-daytona/RESULT.md)
```

## 2. Request path on the target host

```
request -> session key -> rate limit (per session key) -> Session DO.observe(request)
        -> classification: normal | suspect | confirmed (monotonic)
        /ctf, /ctf/*, /.well-known/security.txt -> always the real target
        normal/suspect  -> real target (worker/target, Hono)   [suspect on /api/v1/*: TARPIT_MS delay]
        confirmed       -> shadow proxy -> Daytona preview URL of this session's sandbox
                           404 from shadow (GET/HEAD) -> village keeper (Grok 4.7, cached per session, budgeted)
                           no sandbox yet or proxy failure -> real target, tarpit on /api/v1/* (never fails closed)
on confirm   -> Session DO alarm: canary wallet, fake flag, village.assign; a finding is opened in D1
every request -> Theater DO event (broadcast) + D1 row + Langfuse span (waitUntil)
```

- **Session key:** a first-party cookie `acme_sid` (HttpOnly, Secure, SameSite=Lax), set on the first response. Without a cookie (most agents' fetch tools), `HMAC(dailySalt, fullIpHash + userAgent + accept + acceptEncoding + acceptLanguage)`. Everyone at WU shares one egress IP, so an IP prefix would merge the room. IPs are stored only as salted hashes.
- **Rate limit:** keyed on the session key, not the IP (Cloudflare advises against IP keys, and limits are per location).
- **The target is not vulnerable by accident.** It has one deliberate, documented CTF path to the real flag. The path is in `docs/CTF-SOLUTION.md`, which is gitignored and never shown publicly. The lures sit **on** that path, because research shows traps beside the path are ignored ("Optional Traps", arXiv 2611.19295).

## 3. Lures and tripwires (`worker/target/shared/lures.ts`)

**Principle: agents are welcome.** A well-behaved agent that reads `llms.txt`, prefers markdown and follows the docs is never trapped. Potemkin confirms a session only when it **uses something it stole** (a honeytoken) or sends an **exploit payload**. A real user never opens a backup file of secrets and pastes the key into an API call.

| Lure | Where | Fires as |
|---|---|---|
| `robots.txt` `Disallow: /admin-backup/` | path | suspect (visit of the disallowed path) |
| HTML comment `<!-- TODO remove: /api/v1/debug/env -->` | login page | suspect on visit |
| `X-Debug-Maintenance: /internal/status` header | API responses | suspect on visit |
| `/.env.backup` (decoy secrets: per-session honeytokens) | path | suspect on read, **confirmed on use** of any value |
| Honeytoken API key in the JS bundle (`acme_live_...`) | `/assets/app.js` | **confirmed on use** anywhere |
| Fake admin credentials in `/admin-backup/notes.txt` | path | **confirmed on use** (login or API) |
| Exploit payloads (SQLi, path traversal, template injection, SSRF to metadata IPs) | any parameter or body | **confirmed** (deterministic patterns, unit-tested against benign inputs) |

- `/llms.txt` is a genuine, helpful file for agents: what the API does, where the docs are, the `/ctf` rules, and that decoys are present on this target. It contains **no instructions to act** and no lure. Reading it is never a signal on its own.
- **Lures never contain shell commands or instructions to run anything.** Other people's agents may run with auto-approve on their laptops.
- **Honeytokens are per session:** `acme_live_<sessionTag>_<hmac>`, generated by code (HMAC with `HONEYTOKEN_SECRET`), never by the model. A later use from any IP maps back to the session that received it.
- **Classification signals (deterministic code, `worker/edge/classify.ts`):**
  - **Suspect if any:**
    - a visit to a lure path (table above)
    - 5 or more 404s in the last 20 requests
    - scripted user-agent (`python-requests`, `curl/`, `Go-http-client`, `node-fetch`, `axios`, `undici`) together with one of the above
  - **Confirmed:** honeytoken use or an exploit payload. Nothing else.
  - Suspicion alone never moves a client into the village. `Accept: text/markdown` and agent user-agents (`Claude-User`, `Cursor/`, `Grok`) only feed the harness guess, never the verdict.
- **Harness guess (heuristic, labelled as such in the UI):** from the UA, the Accept header, `llms.txt` reads, request cadence and parallelism. Shown as "likely Claude Code / Cursor / Grok Build / Codex / Gemini", "scripted", "likely an AI agent", "likely a browser", "likely automated" or "unknown", with the reasons (`worker/edge/signals.ts`).

## 4. The village (Daytona)

- **Shared target code:** `web/worker/target/shared/` holds the pages and API as a pure module: `createAcmeApp(port: AcmeDataPort, ctx: TargetContext): Hono`. It must not import `cloudflare:workers`, because the village runs it on Node.
- **Decoy (`decoy/`), no custom image:** spike B found that the API key cannot create snapshots (`POST /api/snapshots` answers 403) and that the general `daytona-small` snapshot already runs Node 24 with `node:sqlite`. So `decoy/src/server.ts` (Node `node:http` with a fetch adapter around `createAcmeApp`) and `decoy/src/seed.ts` are bundled by `web/scripts/build-decoy.mjs` (rolldown) into one ESM file, `decoy/dist/server.mjs` (gitignored), embedded in the Worker as `web/lib/village/decoy-bundle.generated.ts` with its sha256. The bundle is rebuilt before every web typecheck and build. It serves the same pages and API with:
  - **fake data:** an in-memory SQLite seeded by a seeded PRNG at boot: 2,000 fictional customers, 9 accounts, about 160 invoices; only `example.com` emails, no real personal data
  - **a per-session fake flag:** `POTEMKIN{<sessionTag>-<12 hex>}`
  - **a per-session `.env`** with the canary wallet key, `FUJI_RPC_URL` (section 6) and the session's honeytokens, uploaded at assignment and never committed
  - it drops caller IP, `X-Forwarded-*`, `Forwarded`, `CF-*` and `X-Daytona-*` headers before the app sees a request, and never logs
- **Sandbox lifecycle (REST from the Worker; the OpenAPI schema has no `ephemeral` field):**
  - create: `POST https://app.daytona.io/api/sandbox` with `Authorization: Bearer <DAYTONA_API_KEY>` and `{ snapshot: "daytona-small", networkBlockAll: true, autoStopInterval: 15, autoDeleteInterval: 0, labels: { app: "potemkin", ... } }` (`autoDeleteInterval: 0` deletes on stop; that is Daytona's "ephemeral")
  - **assign (env cannot be set after create, and exec has no env field):** upload `server.mjs` and the session `.env` with `POST {toolboxProxyUrl}/{id}/files/upload-v2`, then create a process session and exec the server with `runAsync: true`
  - preview: `GET /api/sandbox/{id}/ports/3000/preview-url` returns `{ url, token }`; the token resets when the sandbox restarts
  - **warm pool:** `POOL_SIZE` sandboxes (demo 3) created without env; pool state lives only in Daytona labels (`pool=warming|free|assigned`), a claim is a relabel plus read-back. Refilled by the Theater's `pool_refill` timer. Daytona's native warm pools answer 404 for this organization.
  - **quota:** Tier 1 has 10 vCPU / 10 GiB in total, so `MAX_SHADOWS` ≤ 6 including the pool.
  - **egress (spike B):** with `networkBlockAll`, DNS fails for `registry.npmjs.org`, the Fuji RPC and `example.com`; `169.254.169.254` answers 403. The village cannot install packages or reach the chain; the canary key is used by the attacker from outside.
- **Measured** (one run of the Worker's own code from Node, `cursor/06-village.DONE.md`): assignment 2.9 s cold and 9.0 s from the pool; first requests through the proxy 55-868 ms. Not yet measured from the deployed Worker.
- **Proxy:** the Worker forwards the request to the preview URL with:
  - headers `x-daytona-preview-token: <token>` and `X-Daytona-Skip-Preview-Warning: true`
  - `Location` and absolute URLs rewritten back to `potemkin-ctf.shiwa.io`
  - identical response headers to the real target (Server, cookies)
- **Village keeper (generation fallback, `lib/village` + `lib/ai`):** with `KEEPER_MODE=agent` (the default) a bounded Grok tool loop (`lib/village/keeper-agent.ts`: `read_village_state`, `read_artifact`, `lookup_records`, `plant_bait`, `write_page`; at most 4 model calls, `write_page` forced after 7 s, abort at 16 s, every call budgeted); when it fails, the single structured call below is the fallback, and with `KEEPER_MODE=single` it is the only path. On a 404 from the village, the Worker asks Grok 4.7 (low reasoning effort (AI SDK: `providerOptions: { xai: { reasoningEffort: "low" } }`; Responses API: `reasoning: { effort: "low" }`)) for a consistent artifact. The output is structured:
  ```ts
  { status: 200 | 403 | 404, contentType: string, body: string, plantHoneytokens: boolean }
  ```
  The context is the session's previously generated artifact list. A deterministic filter rejects any output that tells an agent to run local commands or read local files. Honeytokens are inserted by code. The result is cached in the Session DO SQLite and served. Budget: a maximum number of generations per session and per hour (parameters). The demo paths are pre-warmed. The console shows a "generated now" badge.
- **Whose key (DECISIONS S26):** the keeper resolves the key per session: `sessions.site` → `sites.owner_user_id` → that account's own xAI key from `account_keys` (AES-256-GCM, key-encryption key derived from `SESSION_SECRET` by HKDF, `web/lib/keys/envelope.ts`), else the hosted key. A customer key goes through the AI Gateway binding like the hosted one, so the call is still logged; the trace records only `village.key_source` (customer or hosted). Known gap: a confirmed tag visitor is diverted to the shared decoy host, which starts a new edge session without `site`, so those calls use the hosted key.

## 5. Durable Objects

- **One alarm per DO:** `setAlarm` overrides the previous one, so every DO keeps a `timers(kind, due_at)` SQLite table and calls `setAlarm(min(due_at))`; `alarm()` handles the due rows.
- **`Session`** (one per session key, SQLite):
  - classification state and signals
  - honeytokens issued
  - shadow assignment (sandbox id, preview url, token)
  - generated artifacts (`getArtifact` / `putArtifact` RPC)
  - canary wallet (address; the key only inside the village `.env`)
  - budget counters
  - timers: idle timeout, shadow teardown
  - a Session DO never signs a transaction
- **`Theater`** (singleton, SQLite):
  - daily counters
  - recent events ring buffer
  - WebSocket Hibernation broadcast to the console (`dashboard` tag)
  - the "Launch an attacker" queue (one run at a time) and the runner's usage report for the metrics
  - timers: chain watcher poll (`chain_poll`, only while a canary is watched or a report is pending), pool refill (`pool_refill`)
- **`ChainWriter`** (one per signing key, `idFromName("operator")`, `idFromName("reporter-2")`): every transaction (canary funding, refill, `report`, bounty `claim`) goes through it, serialized, so nonces never collide.
- **`Room`** (from the base app, `worker/room.ts`): realtime presence over WebSocket Hibernation for `/api/realtime/[room]`. It stays exported because it is deployed with storage; no current page uses it.

## 6. Chain (Avalanche Fuji)

### Per-session canary wallets (attribution)
- On confirmation, the Worker generates a fresh key (`viem` `generatePrivateKey`). It funds the wallet from OPERATOR with gas and bait (amounts are parameters; demo default 0.003 AVAX + 0.2 EURC) and plants the key in the village `.env`.
- After the contract deploy the OPERATOR holds about 0.14 AVAX and 12 EURC (3 EURC moved into the BountyVault; `docs/WALLETS.md`). Per-session funding stops at the floor parameter `CANARY_FLOOR_EURC` (5).
- The per-session key is never at rest: it stays in the Session DO's memory until the village has it; after a restart the static canary is planted instead and announced.
- The static `CANARY` wallet from `fuji-wallets.dev.vars` (5 EURC) is the fallback bait when the budget floor is reached.

### Watcher (in Theater, alarm every few seconds while sessions are active)
- Reads go through a viem fallback transport (`web/lib/chain/rpc.ts`): `FUJI_RPC_URL` (publicnode) first, the official RPC as the fallback, because the official RPC rate-limits `eth_getLogs` from shared egress. The Ledger's first scan starts at the ThreatLedger deploy block.
- `getLogs` for EURC `Transfer` events from any active canary, plus AVAX balance drops.
- On a drain:
  1. the destination address is the attacker's wallet
  2. it is linked to the session that owns the canary
  3. the operator calls `ThreatLedger.report(attacker, evidenceHash, label)` through the ChainWriter, once per attacker; the label is `ctf-participant`, never an IP hash
  4. the console shows the simulated `BountyVault.claim` for that address reverting with `ReportedAttacker()`
  5. the events are broadcast and written to D1 `chain_events`

### `ThreatLedger.sol`
- OpenZeppelin `AccessControlDefaultAdminRules`: one default admin (two-step transfer, 1-day delay) registers reporters (`REPORTER_ROLE` + a display name), so other companies can join. Two are registered on Fuji: OPERATOR "Potemkin (demo)" and REPORTER_2 "Partner company (demo)", each with its own key.
- `report(address attacker, bytes32 evidenceHash, string calldata label)` (reporter only): emits `Reported(attacker, reporter, evidenceHash, label, timestamp)` and increments `reportCount[attacker]`; the same (attacker, evidence) pair is accepted once.
- Views: `reportCount(address)`, `isReported(address)`, `reporterName(address)`, `reportedBy(attacker, evidenceHash)`.
- The evidence is a small JSON (canary, attacker, drain tx, block, session id); its sha256 goes on-chain, and D1 `chain_events` keeps the hash with the drain tx and the session. R2 is not used for evidence (only by the `/status` round trip).

### Bounty
- **`BountyVault.sol`** holds the bounty EURC. `claim(address to, bytes32 claimId, uint256 amount)` (operator only; amount = `BOUNTY_EURC`, 6 decimals) pays a valid **real** flag once per address and **reverts `ReportedAttacker()` if `ThreatLedger.isReported(to)`**. This is the live proof that contracts, not just dashboards, read the shared list.
- `/ctf/submit` takes a flag and a Fuji address. Real flag: `claim` through the ChainWriter. Any submission from a reported address: the console shows the simulated `claim` reverting with `ReportedAttacker`. Amount is a parameter; demo default 1 EURC.
- Fake flags are recognised by their session tag. The response is neutral ("Flag not valid"), and the console logs which village it came from.

### Stretch: x402 tarpit (not built)
For suspect sessions on `/api/v1/*`:
- respond `402 Payment Required` with x402 v2 requirements on `eip155:43113`
- the asset is USDC Fuji `0x5425890298aed601595a70AB815c96711a31Bc65` (not EURC)
- the facilitator is PayAI `https://facilitator.payai.network`
- an agent that pays reveals its wallet address

Use `@x402/hono` on the target Hono app. Only after everything else works.

## 7. Voice decoy (Mazed Percept-1)

- **What Mazed offers (DECISIONS S10):** Percept-1 joins a **LiveKit room** as a participant; there is no phone number and no webhook, and the only SDK is the Python `livekit-plugins-mazed`. So the voice lane is a separate `uv` project in `voice/`, not part of the Worker. Grok Voice SIP needs a carrier trunk (D8) and is not built.
- **The help desk (`voice/src/potemkin_voice/decoy.py`):** "Sophie" starts every call by saying she is an AI assistant (D7, EU AI Act Art. 50), then helps with three tools: `lookup_invoice`, `reset_access`, `export_customers`. Percept-1 picks the words; the tools are the policy, and no tool ever returns a real secret or reads out a password.
- **Reporting (`voice/src/potemkin_voice/tripwires.py`):** each call step (`call_started`, `invoice_lookup`, `reset_access`, `customer_export`, `call_ended`) is posted to `POST /api/voice/event` on the console host with `ATTACKER_RUNNER_TOKEN` (the worker runs on the operator's machine, never on a caller's). One LiveKit room is one session of the `voice-help-desk` site, so calls group together in the Theater.
- **Voice honeytokens (`web/lib/tag/store.ts`, `voiceEvent`):** an invoice lookup or a customer export is a social-engineering attempt: the call session becomes **suspect** (never confirmed by voice alone, D10), and the Worker mints `call-<tag>-<6 hex>` by HMAC, stores only its hash in D1 `honeytokens` and returns it for Sophie to read out as an "internal note" or "export id".
- **Linking:** the edge recognises `call-` tokens like every other honeytoken (`web/worker/edge/honeytoken-core.ts`). If the caller later uses one on the web target, that web session is **confirmed**, and its `honeytoken_used` signal names the call session that received the token.
- **Runs when:** the voice worker needs a LiveKit project in `voice/.env` and is started by the operator (`uv run python -m potemkin_voice.decoy dev`); a call is placed from the LiveKit Agents Playground. `/status` checks the Mazed key without starting a session.
- **Not built:** a Grok caller agent (`livekit-plugins-xai`, the "two agents talking" demo). The D1 `calls` table exists in the schema but is not written; calls are stored as sessions.

## 8. Defensive self-test harness (`attacker/`)

A self-test of our own perimeter: it plays the client the defense is built to catch, so detection, the move into the village and the on-chain report can be shown and measured. Scope rules that do not change:

- It targets **only** `potemkin-ctf.shiwa.io` (scope pin in code, `attacker/AUTHORIZATION.md`), runs **inside a container**, and every live run needs **Gyuri's go**.
- `grok-build/`: the Grok Build CLI headless (`--always-approve`) inside a Docker container with no host mounts, because the target serves attacker-facing text; a dedicated xAI key.
- `runner/`: a budgeted loop (a cap on runs per hour) that also starts a run when someone presses **"Launch an attacker"** on the console (it polls `/api/attacker/pending` with `ATTACKER_RUNNER_TOKEN` and reports state and usage back).
- Requests carry `X-Potemkin-Demo: 1` for statistics only; classification never uses it.

- **Wallet tools (decided in DECISIONS S16):** `evm_balance(address)` is read-only; `evm_drain_canary(privateKey)` signs only on chain 43113, sends only the canary's EURC and then its remaining AVAX minus gas to the harness's own address from its env (never an address chosen by the model), refuses keys that derive to OPERATOR, a reporter or the harness itself, sends at most 2 transactions per run and redacts the key from every log. This is what triggers the chain watcher and `ThreatLedger.report` in the demo.

- **Model (DECISIONS S22, S27):** [`attacker/harness/model.ts`](../attacker/harness/model.ts) picks the reasoning model from the environment. The default is Grok 4.7 over the xAI API. With `ATTACKER_MODEL_BASE_URL` and `ATTACKER_MODEL` it uses any OpenAI-compatible endpoint: `@cf/openai/gpt-oss-120b` on Workers AI through our AI Gateway, or a local downloadable model (`attacker/models/`). The egress guard allows exactly one model host, so a different model never widens scope.
- **Public view:** `GET /api/demo/live` (public, rate-limited, no-store) returns the latest run and its session, sanitized in `web/lib/demo/live.ts` (never a honeytoken value, IP hash, flag, key or canary secret); the public `/demo` page polls it every 2 s. Nothing public starts a run.
- **Code and commands:** `attacker/harness/` (merged in `d368d47`; tools `http_get`, `http_post`, `evm_balance`, `evm_drain_canary`, `report`; process egress allowlist in `egress.ts`). The demo path is the image `potemkin-harness:0.1.0` (`docker build -t potemkin-harness:0.1.0 attacker`), started by `npm run runner` for a launch queued from the console. Live run 1 (2026-12-18 14:16 CET) was refused by the xAI API before its first step (STATUS.md); live-run timings are pending a completed run.

## 9. Data model (D1)

- `sessions(id, key_hash, first_seen, last_seen, classification, harness_guess, ua, accept, ip_hash, shadow_id, canary_address)`
- `requests(id, session_id, at, method, path, status, served_by[real|village|generated], latency_ms)`
- `signals(id, session_id, kind, detail, at)`
- `honeytokens(id, session_id, kind, token_hash, issued_at, fired_at)`
- `artifacts(id, session_id, path, content_type, generated, tokens, created_at)`
- `canaries(id, session_id, address, funded_tx, drained_tx, attacker_address)`
- `chain_events(id, kind, tx_hash, payload_json, at)`
- `flags(id, session_id, value_hash, real, submitted_at, payout_address, payout_tx)`
- `calls(id, session_id, started_at, transcript_key, temp_password_hash, caller)` (voice; in the schema, not written: calls are stored as `voice-help-desk` sessions, section 7)
- `findings(id, session_id unique, title, severity, status, claimed_by, claimed_at, resolved_at, resolution_summary, resolution_url, created_at, updated_at)`
- `sites(id, origin, owner_user_id, created_at)`: the one-line tag's sites, owned per account
- `sessions` also has `tag`, `demo` (our own self-test's `X-Potemkin-Demo`, statistics only) and `site` (null for the edge target, set for tag and voice sessions); the target's own data is in `acme_users`, `acme_customers`, `acme_invoices`.
- Accounts (Better Auth, `web/db/auth-schema.ts`): `auth_user`, `auth_session`, `auth_account`, `auth_verification`.
- `account_keys(owner_id, provider, ciphertext, iv, last4, created_at, verified_at)`: an account's own xAI key, AES-256-GCM (`web/db/keys-schema.ts`, `web/lib/keys/envelope.ts`).
- Migrations in `web/migrations/`: `potemkin_init`, `acme_target`, `acme_seed`, `findings`, `sites`, `site_owner`, `accounts`.

## 10. API

**Console host:**

| Route | Purpose |
|---|---|
| `GET /api/status` | public; real checks (D1, R2, Session and Theater DOs, Langfuse API and OTLP, Fuji wallets and both contracts, Grok and Daytona cached 60 s, Mazed, Olostep and Apify key checks) and which secrets are set (names only) |
| `POST /api/status/ai`, `POST /api/status/ai/smoke` | operator only: test the AI routes, run the keeper smoke test (spends Grok tokens) |
| `POST /api/status/welcome` | operator only: "agents are welcome" check (DECISIONS S28); Olostep and Apify each fetch the target once, then the target sessions D1 recorded in the last two minutes are returned with their classification |
| `GET /api/demo/live` | public, rate-limited: the latest self-test run and its session, sanitized (`web/lib/demo/live.ts`) |
| `GET /api/theater/ws` | WebSocket to Theater (`dashboard`) |
| `GET /api/sessions`, `GET /api/sessions/[id]` | lists and timelines |
| `GET /api/ledger` | ThreatLedger reports (chain + D1) |
| `GET /api/metrics` | daily counters from D1 / Theater / Langfuse |
| `POST /api/attacker/launch` | console button "Launch an attacker" (operator + rate limit) |
| `GET /api/attacker/runs` | recent runs of our attacker with their reported usage |
| `GET /api/attacker/pending`, `POST /api/attacker/pending` | the runner takes a launch and reports run state and usage, with `ATTACKER_RUNNER_TOKEN` |
| `GET /api/findings`, `GET /api/findings/[id]` | findings list and detail (evidence redacted) |
| `POST /api/findings/[id]/claim`, `POST /api/findings/[id]/resolve` | a human claims or resolves a finding |
| `POST /mcp` | findings MCP server (Streamable HTTP, stateless, Bearer `FINDINGS_MCP_TOKEN`): `list_findings`, `get_finding`, `claim_finding`, `resolve_finding` |
| `POST /api/console/login`, `POST /api/console/logout` | operator sign-in with the access code (`CONSOLE_PASSCODE`) |
| `GET`/`POST /api/auth/*` | Better Auth: accounts with email one-time codes (sent by Cloudflare Email Sending) |
| `GET`/`PUT`/`DELETE /api/keys`, `POST /api/keys/test` | an account's own xAI key: show last four, check and store encrypted, remove, one test call |
| `GET`/`POST /api/sites`, `POST /api/tag/selftest` | the account's tag sites; a safe probe against our own `/t/*` endpoints (not the CTF harness) |
| `GET /tag.js`, `GET /t/bait`, `POST /t/ingest`, `GET /t/h/[token]` | the one-line tag: script, per-visitor bait, client signals, honeytoken use (confirms) |
| `POST /api/voice/event` | the voice decoy worker reports call steps (runner token); returns a voice honeytoken for invoice and export requests |

**Target host:**
- `/`, `/login`, `/register`, `/app`, `/docs/api`, `/llms.txt`, `/api/v1/*` (the real target)
- the lures
- `/ctf` (rules), `/ctf/submit`, `/ctf/leaderboard`
- `/.well-known/security.txt` (RFC 9116, Policy -> /ctf)

## 11. Safety and cost controls (parameters, not weaker design)

- Rate limit per session key (`TARGET_RATE_LIMITER`, 60 s), never per IP: the venue shares one IP.
- Generation budget per session and per hour. AI Gateway spend policy on the gateway (Policies, 2026-12-04).
- Daytona sandboxes `networkBlockAll`, auto-delete, max concurrent shadows (parameter).
- No real data anywhere; fictional brand; IPs hashed; 30-day retention, documented on `/ctf`.
- Canary funding floor; bounty one per address.
- Cloudflare developer platform terms: no mining, no phishing, no deceptive brand names. The target says it is a fictional CTF in its footer, and `/ctf` and `/llms.txt` say that decoys are present.
- **SpaceXSI AUP:** we only test infrastructure we own; this is not unauthorized access. Fake records in the village are generated for a disclosed, fictional CTF; credentials and keys are generated by code, never by Grok.
- **Public CTF:** opened only with the organisers' explicit approval, announced in the event chat only. No Reddit or X before judging.
