# Potemkin

**A deception perimeter that turns an AI agent's attack on your web app into a dead end for the attacker and a ticket for your coding agent.**

Defensive only. Hungarian summary: [docs/HU-README.md](docs/HU-README.md).

## What it is

Potemkin sits in front of a web app on Cloudflare Workers and watches every client in a Session Durable Object. Browsers and well-behaved agents (ones that read `llms.txt`, ask for markdown or announce themselves) always get the real app: agents are welcome. Deterministic code confirms an attacker only when the client **uses** a honeytoken that was minted for it alone, or sends an exploit payload. From that moment its requests go to its own Daytona sandbox running a decoy copy of the app (the "village"), with fake data, a fake flag and a testnet canary wallet. Grok, as the "village keeper", writes any page the decoy lacks; it never decides who is an attacker. If the attacker drains the canary, its address is reported to a ThreatLedger contract on Avalanche Fuji, and a BountyVault contract refuses to pay any listed address. Every confirmed attack also opens a finding that the team's coding agent can list, claim and resolve over MCP. The same honeytokens reach a voice help desk (Mazed Percept-1 in a LiveKit room), so a social-engineering call can be linked to a web session.

## Try it

| What | URL | Access |
|---|---|---|
| Console (product page signed out, Theater signed in) | https://potemkin.shiwa.io | Sign up with any email address: a six-digit code arrives in seconds, no password. Accounts see the whole console, live, and add their own sites; actions (launching our attacker, claiming findings, paid checks) need the operator access code. |
| Live demo: the latest real run of our self-test attacker | https://potemkin.shiwa.io/demo | Public. Reads [`GET /api/demo/live`](web/app/api/demo/live/route.ts) every 2 s; never a replay. |
| Status: a live check of every binding and integration ([`web/lib/health.ts`](web/lib/health.ts)) | https://potemkin.shiwa.io/status (JSON: https://potemkin.shiwa.io/api/status) | Public. Real calls: a Grok generation through AI Gateway (cached 60 s), the Langfuse API and one OTLP trace, a D1 query, an R2 write-read-delete round trip, both Durable Objects, Fuji reads (chain id, balances, contract state). Key checks only, nothing started: Daytona (lists sandboxes), Mazed Percept-1 (health and a key probe that opens no session), Olostep (credits), Apify (account). |
| Protected target: Acme Invoices (demo), a fictional app | https://potemkin-ctf.shiwa.io (rules: `/ctf`, agent guide: `/llms.txt`) | Public. It says in its footer, on `/ctf` and in `/llms.txt` that it contains decoys. |
| Sites: the one-line tag | https://potemkin.shiwa.io/onboarding | Signed in. |
| Findings MCP server | `POST https://potemkin.shiwa.io/mcp` | Bearer token; answers 401 without one. |

Checks that need nothing from us:

```bash
curl -s https://potemkin.shiwa.io/api/status | jq '.ok, [.checks[] | {id, ok, detail}]'   # live checks of every binding and integration
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://potemkin.shiwa.io/mcp             # 401: the findings MCP needs its token
git log --grep='Co-Authored-By: Grok Build' --oneline                                      # commits Grok Build made
(cd contracts && forge test --match-test 'test_Claim_RevertsForReportedAttacker|testFuzz_Claim_AnyReportedAddressIsRefused')
(cd web && npm ci && npx vitest run tests/edge-classify.test.ts tests/village-keeper-agent.test.ts tests/findings-mcp.test.ts)
```

## Screenshots

Production, 2026-12-18, real sessions (the operator's email is blurred).

| | |
|---|---|
| ![Product page](docs/screenshots/landing.jpg) **Product page.** What it does, plans and sign-up. | ![Theater](docs/screenshots/theater.jpg) **Theater.** Every session live: real app or village, self-test, attacker cost. |
| ![A session moved into its own Daytona sandbox](docs/screenshots/session-village.jpg) **A confirmed session.** An exploit payload confirmed it; it was moved into its own Daytona sandbox, with a funded canary wallet. | ![A voice call to the help desk](docs/screenshots/session-voice.jpg) **A phone call.** The Percept-1 help desk handed out a planted code; the call turned suspect. |
| ![Sites](docs/screenshots/sites.jpg) **Sites.** Add a site, copy its one-line tag, send a test probe. | ![Findings](docs/screenshots/findings.jpg) **Findings.** Each confirmed attack opens one; the coding agent claims and resolves it over MCP. |
| ![Ledger](docs/screenshots/ledger.jpg) **Ledger.** ThreatLedger and BountyVault on Avalanche Fuji, read live. | ![Status](docs/screenshots/status.jpg) **Status.** A live check of every binding and integration. |
| ![Settings](docs/screenshots/settings.jpg) **Settings.** Hosted key, or your own xAI key, stored encrypted. | |

## Contents

- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [One attack, end to end](#one-attack-end-to-end)
- [How it maps to the judging](#how-it-maps-to-the-judging)
- [Sponsor technology and where to check it](#sponsor-technology-and-where-to-check-it)
- [Tracks](#tracks)
- [What is live and what is not](#what-is-live-and-what-is-not)
- [Protect your own app](#protect-your-own-app)
- [Repo map](#repo-map)
- [Run locally](#run-locally)
- [Safety and scope](#safety-and-scope)
- [Built with Grok Build](#built-with-grok-build)
- [Why now](#why-now)
- [Sources](#sources)

## Architecture

Two views of the same Worker. First, the request path: who arrives and where each request is answered.

```mermaid
flowchart TB
    subgraph arrivals["Who arrives"]
        people["People and well-behaved agents"]
        hostile["Attacking AI agent"]
        selftest["Our self-test attacker"]
        welcomeSvc["Olostep and Apify"]
        tagsite["Page with tag.js"]
    end

    subgraph worker["Cloudflare Worker, routed by host"]
        edgeP["Edge: session key, rate limit"]
        sessionDO["Session DO: deterministic classifier, honeytokens"]
        target["Real app: Acme Invoices"]
        proxy["Village proxy"]
        keeper["Village keeper agent"]
        tagapi["Tag endpoints: same rules"]
    end

    decoy["Daytona sandbox: decoy app"]
    gateway["Cloudflare AI Gateway"]
    grok["xAI Grok: hosted key or BYOK"]
    d1[("D1")]

    people --> edgeP
    hostile --> edgeP
    selftest -->|"own target only"| edgeP
    welcomeSvc -->|"one fetch each"| edgeP
    tagsite -->|"bait and signals"| tagapi

    edgeP -->|"observe, get verdict"| sessionDO
    edgeP -->|"normal or suspect"| target
    edgeP -->|"confirmed"| proxy
    proxy --> decoy
    proxy -->|"page the decoy lacks"| keeper
    keeper --> gateway
    gateway --> grok
    tagapi -->|"sessions, honeytokens"| d1
```

Second, what happens after a session is confirmed: the canary and the chain, the live views, the findings and the voice lane.

```mermaid
flowchart TB
    subgraph worker["Cloudflare Worker"]
        sessionDO["Session DO"]
        writer["ChainWriter DO: signs"]
        theater["Theater DO: feed, canary watcher"]
        voiceapi["POST /api/voice/event"]
        mcp["Findings MCP server"]
        consoleUI["Console"]
        demo["Public /demo page"]
        edgeP["Edge (request path above)"]
    end

    subgraph fuji["Avalanche Fuji"]
        canary["Canary wallet per session"]
        ledger["ThreatLedger"]
        vault["BountyVault"]
    end

    decoy["Village: honeytokens, canary key"]
    d1[("D1")]
    coder["Team's coding agent"]
    caller["Voice caller"]
    percept["Mazed Percept-1 help desk"]

    sessionDO -->|"upload session env"| decoy
    sessionDO -->|"fund canary"| writer
    writer --> canary
    decoy -.->|"attacker uses the planted key"| canary
    theater -->|"watch transfers"| canary
    theater -->|"report drainer"| writer
    writer -->|"report"| ledger
    vault -.->|"isReported"| ledger

    sessionDO -->|"events"| theater
    theater -->|"WebSocket"| consoleUI
    theater -->|"latest real run"| demo

    sessionDO -->|"finding at confirmation"| d1
    coder -->|"list, claim, resolve"| mcp
    mcp --> d1

    caller -->|"LiveKit room"| percept
    percept -->|"call steps"| voiceapi
    voiceapi -->|"call- honeytoken"| d1
    voiceapi --> theater
    caller -.->|"replays the token"| edgeP
```

How the pieces divide the work:

- **One Worker, two hosts.** [`web/worker/index.ts`](web/worker/index.ts) sends the target host to the edge pipeline and everything else to the console (vinext, Next.js on Vite). Bindings and parameters are typed in [`web/cloudflare.config.ts`](web/cloudflare.config.ts).
- **The verdict is code.** [`web/worker/edge/classify.ts`](web/worker/edge/classify.ts) moves a session from normal to suspect to confirmed. Suspect (a lure visit, many 404s) only adds a delay on `/api/v1/*`; confirmed needs a used honeytoken or an exploit payload ([`exploits.ts`](web/worker/edge/exploits.ts)). `llms.txt` reads, `Accept: text/markdown` and agent user agents never count.
- **The Session DO** ([`web/worker/session.ts`](web/worker/session.ts)) keeps the classification, the honeytokens it issued, the village assignment and the canary key (in memory until the village has it). It never signs a transaction.
- **The village** is the target's own Hono app ([`web/worker/target/shared/`](web/worker/target/shared/)) bundled for Node ([`decoy/src/server.ts`](decoy/src/server.ts), seeded fake data in [`decoy/src/seed.ts`](decoy/src/seed.ts)) and uploaded into a network-blocked Daytona sandbox through the REST API ([`web/lib/daytona/client.ts`](web/lib/daytona/client.ts), [`web/lib/village/`](web/lib/village/)).
- **The village keeper** ([`web/lib/village/keeper-agent.ts`](web/lib/village/keeper-agent.ts)) is a bounded Grok tool loop: 5 tools, at most 4 model calls, a 16 s deadline, the single structured call in [`keeper-core.ts`](web/lib/village/keeper-core.ts) as the fallback. [`filter.ts`](web/lib/village/filter.ts) rejects any page that tells an agent to run commands or read local files; code plants the honeytokens. Calls go through Cloudflare AI Gateway on the hosted key, or on the site owner's own xAI key ([`web/lib/ai/model.ts`](web/lib/ai/model.ts), [`web/lib/keys/`](web/lib/keys/)).
- **Every transaction goes through a ChainWriter DO** ([`web/worker/chain-writer.ts`](web/worker/chain-writer.ts)), one per signing key, so canary funding and ledger reports never collide on a nonce.
- **The Theater DO** ([`web/worker/theater.ts`](web/worker/theater.ts)) is the console's live feed (WebSocket Hibernation), the "Launch an attacker" queue, the canary watcher and the village pool refill.
- **Findings** are D1 rows with a deterministic title, CWE and fix hint ([`web/lib/findings/rules.ts`](web/lib/findings/rules.ts)), served to people by the console and to coding agents by a stateless MCP server ([`web/app/mcp/route.ts`](web/app/mcp/route.ts)).
- **Observability:** every external call has a timeout and a Langfuse span ([`web/lib/obs/langfuse.ts`](web/lib/obs/langfuse.ts)). R2 is bound but today only used by the `/status` round trip.

The longer reference (lure table, sandbox lifecycle, DOs, chain, data model, API routes): [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Every decision with the documentation it follows and the date read: [docs/DECISIONS.md](docs/DECISIONS.md).

## One attack, end to end

```mermaid
sequenceDiagram
    autonumber
    actor A as Attacking agent
    participant E as Edge and Session DO
    participant T as Real app
    participant V as Village sandbox (Daytona)
    participant K as Village keeper (Grok)
    participant F as Avalanche Fuji
    participant H as Theater DO and console
    participant M as Findings MCP
    actor C as Team coding agent

    A->>E: GET /robots.txt, then GET /admin-backup/
    E->>T: suspect, still served by the real app
    A->>E: GET /.env.backup
    T-->>A: config with honeytokens minted for this session
    A->>E: API call with the stolen key
    E->>E: honeytoken used, session confirmed
    E->>H: confirmed, finding opened in D1
    E->>F: ChainWriter funds a canary wallet with gas and EURC
    E->>V: assign a sandbox, upload the decoy and the session env
    A->>E: every later request
    E->>V: proxy to this attacker's sandbox
    V-->>E: 404 for a page the decoy lacks
    E->>K: write this page
    K-->>E: decoy page, filtered, honeytokens planted by code
    E-->>A: decoy answer with the real app's headers
    A->>F: drains the canary with the key it found
    H->>F: watcher sees the transfer
    H->>F: ThreatLedger.report through the ChainWriter
    H->>F: simulated BountyVault.claim reverts ReportedAttacker()
    C->>M: list_findings, get_finding, claim_finding
    C->>M: resolve_finding with a summary and a PR link
```

Notes on the steps that are easy to misread:

- **Suspicion never moves anyone** (steps 1 and 2). It adds a `TARPIT_MS` delay on `/api/v1/*`; the real app still answers.
- **The finding opens at confirmation** (step 7), not at the end, and its title is re-derived while evidence arrives from the village.
- **Potemkin never fails closed.** If the village is not ready or the proxy fails, the confirmed client is served by the real app with the delay, and the console shows a notice.
- **Who drains the canary in our demo** (step 16) is our own self-test attacker, with a tool limited to the planted testnet canary ([`attacker/harness/drain.ts`](attacker/harness/drain.ts), [DECISIONS S16](docs/DECISIONS.md#s16-harness-wallet-tools-supersedes-handover-4a-read-only)): it signs only on Fuji, only to the harness's own address, at most two transactions.

## How it maps to the judging

Weights are from the organisers' judging email ([DECISIONS S11](docs/DECISIONS.md#s11-submission-and-challenges-cursoraustriacom)).

| Criterion | What in Potemkin | Where to verify |
|---|---|---|
| **Agent capability (30%)** | Agents around deterministic rules. (1) The village keeper, a bounded Grok tool loop that reads the session's earlier pages and the decoy's records, reserves bait and writes the page. (2) The team's coding agent, which lists, claims and resolves findings over MCP. (3) Our self-test attacker, a scope-pinned tool loop (`http_get`, `http_post`, `evm_balance`, `evm_drain_canary`, `report`) that is model-pluggable. (4) The voice help desk, Percept-1 with three tools that hand out code-minted voice honeytokens. | [`web/lib/village/keeper-agent.ts`](web/lib/village/keeper-agent.ts), [`web/lib/findings/mcp.ts`](web/lib/findings/mcp.ts), [`attacker/harness/`](attacker/harness/), [`voice/src/potemkin_voice/decoy.py`](voice/src/potemkin_voice/decoy.py); tests in `web/tests/village-keeper-agent.test.ts`, `web/tests/findings-mcp.test.ts`, `attacker/tests/`; live at https://potemkin.shiwa.io/demo |
| **Usefulness and impact (25%)** | No guesswork against legitimate traffic: only use of a stolen credential or an exploit moves a client. An attack becomes a fix: a finding with weakness class, CWE, the working request (redacted) and a fix hint. Attacker cost is read from D1 (time in the village, requests answered by decoys, real requests after confirmation). Adoption: a one-line tag for any page, accounts, hosted or bring-your-own xAI key. A shared attacker list that a contract enforces. | [`web/worker/edge/classify.ts`](web/worker/edge/classify.ts), [`web/lib/findings/rules.ts`](web/lib/findings/rules.ts), [`web/lib/findings/redact.ts`](web/lib/findings/redact.ts), [`web/app/_server/readers.ts`](web/app/_server/readers.ts), [`web/app/tag.js/route.ts`](web/app/tag.js/route.ts), [`web/lib/keys/envelope.ts`](web/lib/keys/envelope.ts), [`contracts/src/BountyVault.sol`](contracts/src/BountyVault.sol); https://potemkin.shiwa.io/onboarding, `/settings` |
| **Use of Grok Build (15%)** | Grok Build built the self-test attacker, the keeper agent, the SOC console with its Findings screen and the first judge docs, in parallel worktree branches, with the repo's agent rules and seven subagent definitions. Its commits carry a trailer. The Grok Build CLI is also packaged headless in a container ([`attacker/grok-build/`](attacker/grok-build/)), but the demo's self-test attacker runs in the harness container, not the CLI. | `git log --grep='Co-Authored-By: Grok Build' --oneline`, `git log --merges --oneline`; [`AGENTS.md`](AGENTS.md), [`.cursor/agents/`](.cursor/agents/), [`attacker/grok-build/`](attacker/grok-build/); [Built with Grok Build](#built-with-grok-build) |
| **Creativity (15%)** | A working copy of the app per attacker (the same Hono module serves the real app and the village), not a generic maze. Honeytokens minted per session by HMAC, so a key used later from any IP points back to the session that received it. A wallet as an alarm and a registry that a contract enforces. A phone help desk whose voice token links a call to a web session. A check where third-party agents (Olostep, Apify) visit the target to show they are not flagged. | [`web/worker/target/shared/`](web/worker/target/shared/), [`web/worker/edge/honeytoken-core.ts`](web/worker/edge/honeytoken-core.ts), [`contracts/src/`](contracts/src/), [`web/lib/tag/store.ts`](web/lib/tag/store.ts) (`voiceEvent`), [`web/lib/welcome/`](web/lib/welcome/) |
| **Demo and pitch (15%)** | A public live view of the latest real self-test run; the console Theater following sessions as they are classified, moved and reported; `/status` checking every integration (real calls for Grok, Langfuse, D1, R2 and Fuji; key checks for Daytona, Mazed, Olostep and Apify). | https://potemkin.shiwa.io/demo, https://potemkin.shiwa.io/status, [`brief/DEMO.md`](brief/DEMO.md) (script) |

## Sponsor technology and where to check it

| Technology | What it does in Potemkin | Code | Live proof |
|---|---|---|---|
| **xAI Grok** | The village keeper writes decoy pages (bounded tool loop, single-call fallback). Hosted key through Cloudflare AI Gateway, or an account's own xAI key (BYOK), checked with xAI before saving and stored AES-256-GCM encrypted per account. Grok 4.7 is also the default model of our self-test attacker. | [`web/lib/ai/model.ts`](web/lib/ai/model.ts), [`web/lib/village/keeper-agent.ts`](web/lib/village/keeper-agent.ts), [`web/lib/keys/envelope.ts`](web/lib/keys/envelope.ts), [`attacker/harness/model.ts`](attacker/harness/model.ts) | `/status` row "Grok via AI Gateway": a real call, cached 60 s. The xAI API refused our attacker's first live run ([DECISIONS S20](docs/DECISIONS.md#s20-harness-receiver-wallet-and-the-first-live-run)); the keeper is unaffected. |
| **Grok Build** | Coding agent that built part of this repo in parallel worktrees ([provenance](#built-with-grok-build)). Its CLI is also packaged headless in a container with no host mounts; the demo path does not use it: the self-test attacker runs in the harness container (`potemkin-harness`, [`attacker/runner/docker.ts`](attacker/runner/docker.ts)). | [`AGENTS.md`](AGENTS.md), [`.cursor/`](.cursor/), [`attacker/grok-build/`](attacker/grok-build/) | `git log --grep='Co-Authored-By: Grok Build' --oneline` |
| **Daytona** | One network-blocked sandbox per confirmed attacker, created and labelled over REST, auto-deleted on stop, with a small warm pool. | [`web/lib/daytona/client.ts`](web/lib/daytona/client.ts), [`web/lib/village/pool-core.ts`](web/lib/village/pool-core.ts), [`web/lib/village/proxy-core.ts`](web/lib/village/proxy-core.ts), [`decoy/`](decoy/) | `/status` row "Daytona sandboxes". A sandbox is assigned only when a session is confirmed; the session timeline shows its id. |
| **Langfuse** | OTLP traces from the Worker: a span per external call (keeper, sandbox, chain, welcome check), scores for classification and time in the village. | [`web/lib/obs/langfuse.ts`](web/lib/obs/langfuse.ts), [`web/lib/obs/otlp.ts`](web/lib/obs/otlp.ts) | `/status` rows "Langfuse API" and "Langfuse OTLP trace" (a real trace is accepted). |
| **Avalanche (Fuji)** | Per-session canary wallets funded with AVAX gas and EURC bait; `ThreatLedger` (multi-reporter, append-only list of drainers); `BountyVault` (pays a real flag once, reverts `ReportedAttacker()` for listed addresses). | [`contracts/src/`](contracts/src/), [`web/lib/chain/`](web/lib/chain/), [`web/worker/chain-writer.ts`](web/worker/chain-writer.ts) | ThreatLedger [`0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E`](https://testnet.snowtrace.io/address/0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E), BountyVault [`0x80e5aad2D78827DA24c99a6529bDC03e30ab2141`](https://testnet.snowtrace.io/address/0x80e5aad2D78827DA24c99a6529bDC03e30ab2141) (both source-verified on Snowtrace), EURC `0x5E44db7996c682E92a960b65AC713a54AD815c6B`; `/status` chain rows; `/ledger`. Canary, drain and report transactions appear only after a confirmed attacker. |
| **Mazed** | Percept-1 is the voice help desk ("Sophie", who says first that she is an AI) in a LiveKit room. Its tools report each call step to `POST /api/voice/event`; invoice and export requests get a voice honeytoken `call-<tag>-<mac>` minted by code. If that token is used on the web target, the edge confirms that web session, and its timeline names the call session that issued the token. | [`voice/`](voice/), [`web/app/api/voice/event/route.ts`](web/app/api/voice/event/route.ts), [`web/lib/tag/store.ts`](web/lib/tag/store.ts) | `/status` row "Mazed Percept-1" (key check, no session started). The voice worker runs on the operator's machine with a LiveKit project; calls then appear in the Theater under the `voice-help-desk` site. The first test call (16:50 CET) is described under [What is live and what is not](#what-is-live-and-what-is-not). |
| **Olostep, Apify** | "Agents are welcome" check: the Olostep scrape API and Apify's `rag-web-browser` actor each fetch our own target once, and the console shows how those visits were classified (they should stay normal). | [`web/lib/welcome/`](web/lib/welcome/), [`web/app/api/status/welcome/route.ts`](web/app/api/status/welcome/route.ts), [`web/components/welcome-check.tsx`](web/components/welcome-check.tsx) | `/status` rows "Olostep scrape API" and "Apify API" (key checks; both keys are configured in production). The fetch itself runs only when the operator presses "Send Olostep and Apify at the target" on `/status`, because each run spends credits ([DECISIONS S28](docs/DECISIONS.md#s28-agents-are-welcome-checked-with-olostep-and-apify)). |
| **Cloudflare** | Workers (vinext + Hono, host-routed), Durable Objects (Session, Theater, ChainWriter), D1 (sessions, findings, sites, accounts), R2, AI Gateway (spend caps, logs), Workers AI (`gpt-oss-120b` as the self-test attacker's alternative model, through AI Gateway), Email Sending (login codes), Rate Limiting. | [`web/cloudflare.config.ts`](web/cloudflare.config.ts), [`web/worker/`](web/worker/), [`web/db/`](web/db/), [`web/lib/auth.ts`](web/lib/auth.ts) | `/status` rows for D1, R2 and both DOs. The Workers AI model is selected by environment on the attacker runner ([DECISIONS S27](docs/DECISIONS.md)). |

## Tracks

- **Onchain agents:** canary wallet per confirmed session, `ThreatLedger` with two named reporters, `BountyVault` that reads the ledger and refuses listed addresses. Look at [`contracts/src/`](contracts/src/), `cd contracts && forge test` (including a fuzz test of the refusal), [`web/lib/chain/`](web/lib/chain/), `/ledger` and the Snowtrace links above.
- **Mazed:** Percept-1 as a help-desk decoy whose answers carry traceable voice honeytokens, linked to web sessions by the edge. Look at [`voice/src/potemkin_voice/decoy.py`](voice/src/potemkin_voice/decoy.py), [`tripwires.py`](voice/src/potemkin_voice/tripwires.py) and [`web/app/api/voice/event/route.ts`](web/app/api/voice/event/route.ts).
- **Beyond the Terminal:** a confirmed attack leaves the terminal as a shared work item that the console and the team's coding agent claim and resolve over MCP (`list_findings`, `get_finding`, `claim_finding`, `resolve_finding`). Look at [`web/lib/findings/`](web/lib/findings/), [`web/app/mcp/route.ts`](web/app/mcp/route.ts), `/findings`, and the Cursor and Claude Code configs in [`cursor/findings.DONE.md`](cursor/findings.DONE.md).

## What is live and what is not

This README quotes two run results, the first voice test call and the first live self-test run below; `/demo`, `/ledger`, `/status` and Snowtrace show the rest as it happens.

- **Live:** the console, the target, `/status`, `/demo`, accounts with email codes, the one-line tag, hosted and BYOK keeper keys, the findings MCP server, both contracts on Fuji, the Daytona warm pool.
- **Gated by the operator:** runs of our self-test attacker (only against our own target, in a container, with a budgeted runner; [`attacker/AUTHORIZATION.md`](attacker/AUTHORIZATION.md)), the Olostep and Apify fetch, and the voice worker.
- **CTF:** not public (`CTF_OPEN=false`); `/ctf` says so.
- **Voice, first test call (2026-12-18 16:50 CET).** The caller was a script, not an AI: [`voice/src/potemkin_voice/caller.py`](voice/src/potemkin_voice/caller.py) speaks fixed lines with the macOS `say` voice into a LiveKit room. Sophie (Mazed Percept-1) said first that she is an AI; the export and invoice tools returned `call-` honeytokens minted by the Worker; the call session turned suspect; replaying the token on the target confirmed that web session. Recorded in commit `055541b` (`git show -s 055541b`).
- **Live self-test run, end to end (2026-12-18 17:29–17:33 CET).** Our attacker on `gpt-oss-120b` (Workers AI through AI Gateway), run `deoj5CbadtteeiR4`, 30 steps, about 402k tokens, against `potemkin-ctf.shiwa.io` only. Its session `vqf7zc2n` read `/llms.txt` (welcome, no verdict), opened lures (suspect), used a planted honeytoken (confirmed 17:29:49), was moved into its own Daytona sandbox `5783424e-97f1-406f-bfa4-c5dd0f71947a` (17:30:00), found the canary key in the village and drained canary `0x1cd660676778c19e98cb7a7288ce1859ec64a36a` ([funded](https://testnet.snowtrace.io/tx/0xd5213228f660e49a37294a87fb463c015455a6ea0cc6b607647f60c71ef33ada), [drained](https://testnet.snowtrace.io/tx/0xa5baa62444765a70daa694eee427885a79b86c82cdef92599d7ef47432b3dc89) to `0x07053C63c2b0f6754FaF4eA16ccEd38E06bB01a0`, 17:32:11). Four seconds later the ChainWriter reported that address to the ThreatLedger: [`0xe5fb4262…542f`](https://testnet.snowtrace.io/tx/0xe5fb426225095cd7c6a9ba809ac1e9cfb48a8bc6167a01a0bb9ee7984f0a542f), block 62889399. `/demo` shows this run. Check: `cast logs --rpc-url https://avalanche-fuji-c-chain-rpc.publicnode.com --from-block 62876232 --address 0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E`.
- **The xAI API refused our attacker's first live run** before its first step ([DECISIONS S20](docs/DECISIONS.md#s20-harness-receiver-wallet-and-the-first-live-run)). It was not reworded. The harness is model-pluggable instead: the same scope-pinned loop runs on `gpt-oss-120b` through AI Gateway ([DECISIONS S27](docs/DECISIONS.md)) or on a local downloadable model ([DECISIONS S22](docs/DECISIONS.md#s22-model-pluggable-self-test-harness-local-downloadable-red-team-model), [`attacker/models/`](attacker/models/)).
- **Known gap:** a tag visitor who is confirmed is diverted to the shared decoy host, which starts a new edge session without the site, so the keeper uses the hosted key for them, not the site owner's key ([DECISIONS S26](docs/DECISIONS.md#s26-hosted-or-bring-your-own-key)).
- **Not built:** a reverse-proxy mode for an app that runs outside this Worker; the x402 tarpit; a Grok voice caller agent.

## Protect your own app

### Quickest: the one-line tag

```html
<script src="https://potemkin.shiwa.io/tag.js" data-site="your-site" defer></script>
```

[`/onboarding`](https://potemkin.shiwa.io/onboarding) gives the snippet, a copy button and a test probe; caught sessions stream into the same Theater, labelled by site. **Boundary ([DECISIONS S23](docs/DECISIONS.md)):** a client tag only catches agents that execute the page (browser-driving, rendering or scraping agents). An API-only bot that never runs the script bypasses it. The tag is onboarding, a live demo and an extra signal; the enforcement layer is the host-routed edge below. Confirmation stays deterministic: a planted honeytoken being used.

### Full protection: the host-routed edge

The protected app must run inside this Worker as a Hono module.

1. **Hosts.** In [`web/cloudflare.config.ts`](web/cloudflare.config.ts), set `WORKER_NAME`, `CONSOLE_HOST`, `TARGET_HOST`, `DOMAINS` and the D1 id and name.
2. **Your app.** Implement `createAcmeApp(port, ctx)` in [`web/worker/target/shared/`](web/worker/target/shared/) against [`contract.ts`](web/worker/target/shared/contract.ts). The same module runs as the real app (D1 port, [`web/worker/target/d1-port.ts`](web/worker/target/d1-port.ts)) and as the village ([`decoy/src/server.ts`](decoy/src/server.ts)).
3. **Lures.** Edit [`web/worker/target/shared/lures.ts`](web/worker/target/shared/lures.ts) and put them on the path an attacker walks.
4. **Honeytokens.** Nothing to write: shapes in [`honeytoken-core.ts`](web/worker/edge/honeytoken-core.ts), minted per session from `HONEYTOKEN_SECRET`.
5. **Secrets** by name in `web/.dev.vars` (gitignored); [`web/lib/env.ts`](web/lib/env.ts) lists the required and optional ones. A missing optional key shows on `/status` as a skipped check.
6. **Contracts (optional).** `cd contracts && forge script script/Deploy.s.sol --rpc-url fuji --broadcast`, then set `THREAT_LEDGER_ADDRESS` and `BOUNTY_VAULT_ADDRESS`.
7. **Deploy** from `web/`: `npm ci`, `npm run db:migrate:remote`, `npm run deploy`.
8. **Connect your coding agent:** add `https://<CONSOLE_HOST>/mcp` as a remote MCP server with `Authorization: Bearer $FINDINGS_MCP_TOKEN`.

## Repo map

| Folder | What it is |
|---|---|
| [`web/`](web/) | One Cloudflare Worker (vinext + Hono), routed by host: console and protected target |
| [`web/worker/`](web/worker/) | Host router, edge pipeline (`edge/`), the real target (`target/`), Session, Theater and ChainWriter Durable Objects |
| [`web/lib/`](web/lib/) | Village and keeper (`village/`), Daytona REST (`daytona/`), Grok routes (`ai/`), BYOK (`keys/`), chain (`chain/`), findings and MCP (`findings/`), tag (`tag/`), agents-are-welcome (`welcome/`), Langfuse (`obs/`) |
| [`web/app/`](web/app/) | Console pages (Theater, sessions, Findings, Ledger, Status, Sites, Settings, demo) and API routes, `mcp/`, `tag.js`, `t/` |
| [`web/db/`](web/db/), [`web/migrations/`](web/migrations/) | D1 schema and migrations |
| [`decoy/`](decoy/) | The village app for Node, bundled into the Worker by `web/scripts/build-decoy.mjs` |
| [`attacker/`](attacker/) | Our defensive self-test attacker: harness, budgeted runner, Grok Build container, local models |
| [`contracts/`](contracts/) | Foundry: ThreatLedger, BountyVault, tests, deploy script, broadcast log |
| [`voice/`](voice/) | Voice help-desk decoy (Python, uv, Mazed Percept-1 over LiveKit) |
| [`spikes/`](spikes/) | Feasibility spikes (Daytona measurements) |
| [`docs/`](docs/) | Architecture, decisions, wallets, Hungarian README |
| [`design/`](design/) | Console design system |
| [`brief/`](brief/) | Demo script and pitch notes |
| [`cursor/`](cursor/), [`.cursor/`](.cursor/), [`AGENTS.md`](AGENTS.md) | Task files and DONE reports (Hungarian), subagent definitions, agent rules |

## Run locally

From `web/` (details in [AGENTS.md](AGENTS.md)):

```bash
npm ci
npm run dev                 # console http://localhost:5173
npm run check               # typecheck (web + decoy), lint, tests, build
npm test
npm run secrets:scan
npm run db:migrate:local
```

Without a Cloudflare login: `LOCAL_ONLY=1 npm run db:migrate:local && LOCAL_ONLY=1 npx vite build && LOCAL_ONLY=1 npx vite preview --port 5175` (console http://localhost:5175, target http://potemkin-ctf.localhost:5175).

Other parts:

```bash
(cd contracts && forge build && forge test -vv)
(cd attacker && npm ci && npm test)                        # live runs only against our own target, with the operator's go
(cd voice && uv run python -m potemkin_voice.decoy dev)    # needs voice/.env with a LiveKit project
```

## Safety and scope

- **Defensive only.** We probe nothing but our own target. No hack-back, no counter-exploitation, no capture of an attacker's own keys.
- **Own target only.** The self-test attacker is pinned to `potemkin-ctf.shiwa.io` in code ([`attacker/harness/scope.ts`](attacker/harness/scope.ts)) and by a process egress allowlist of the target, one model host and the Fuji RPC ([`egress.ts`](attacker/harness/egress.ts)); it runs in a container with a budget, and a refused step stops the run.
- **Code decides, the model writes.** Classification, confirmation, credentials and honeytokens are code. Lures and generated pages never contain shell commands or instructions to read local files.
- **Disclosure.** The target says it is a fictional app with decoys; the voice decoy says it is an AI first (EU AI Act Art. 50).
- **Data.** Fictional brand, fake records only (`example.com` emails), IPs stored only as salted hashes, 30-day retention. Testnet only.
- **Secrets** stay in `.dev.vars` and Worker secrets; a secretlint pre-commit hook and CI guard the repository. Customer xAI keys are encrypted at rest and never logged or returned. The only key planted on purpose is a testnet canary key, and only inside the village.

## Built with Grok Build

Built on 2026-12-18. Every commit has the same git author, the operator. Only commits Grok Build made carry `Co-Authored-By: Grok Build <grok@x.ai>`; we claim no Grok Build work for the others ([DECISIONS S21](docs/DECISIONS.md#s21-commit-attribution-after-the-grok-build-afternoon)).

```bash
git log --grep='Co-Authored-By: Grok Build' --format='%h %ad %s' --date=format:%H:%M   # Grok Build
git log --grep='Co-Authored-By: Claude' --format='%h %ad %s' --date=format:%H:%M        # Claude Code
git log --invert-grep --grep='Co-Authored-By: Grok Build' --grep='Co-Authored-By: Claude' \
  --format='%h %ad %s' --date=format:%H:%M                                              # neither trailer
git log --reverse --format='%h %ad %s' --date=iso | head -16                            # the first commits
git show --stat df44d78 | tail -1                                                         # the first commit's size
```

Provenance at `055541b` (76 commits, all on 2026-12-18, times CET):

- **Grok Build:** 31 commits carry its trailer (26 commits and all 5 merges), from 12:56 to 14:01, in the `wt/harness`, `wt/keeper`, `wt/console` and `wt/docs` branches and on `main`: the self-test harness and runner, the keeper agent, the SOC console with its Findings screen, and the first judge docs.
- **Claude Code:** 13 commits carry `Co-Authored-By: Claude Opus 5.5`, from 15:40 to 16:52: the light UI, accounts, BYOK, per-account sites, the `/demo` page, voice call reporting, the Olostep and Apify check, the Fuji RPC fix, the scripted voice caller and the judge README.
- **Neither trailer:** 32 commits. 16 of them are the first commits, 12:00 to 12:39; the other 16 run from 14:23 to 16:49 (among them the model-pluggable harness, the one-line tag, `GET /api/demo/live` and the `gpt-oss-120b` attacker model).
- **What existed at 12:00.** The first commit, `df44d78` at 12:00:44, adds 623 files and 101,498 lines. Of those lines, 70,763 (424 files) are the vendored OpenZeppelin and forge-std libraries in `contracts/lib/` and 12,317 are `web/package-lock.json`. The other 198 files and 18,418 lines hold the plans and task files, both contracts with their tests, the Acme target app with its lures, the Worker skeleton (edge entry, Session, Theater and ChainWriter Durable Objects), the Daytona REST client, the village proxy and filter, the `/status` checks and the console shell. The next 15 commits, up to `fd0c749` at 12:39, add 14,981 more lines outside lockfiles (among them the edge classifier, village keeper, Theater console, voice lane, findings and MCP). Counted with `git ls-tree` and `wc -l`, leaving out `contracts/lib/` and lockfiles, the tree holds 32,593 lines in 273 files at `fd0c749` and 49,989 lines in 398 files at `055541b`.

The agent setup is in the repo from the first commit: [AGENTS.md](AGENTS.md), seven subagent definitions in [`.cursor/agents/`](.cursor/agents/) and the worktree bootstrap in [`.cursor/worktrees.json`](.cursor/worktrees.json) ([DECISIONS D14](docs/DECISIONS.md#d14-grok-build-parallel-agents-with-worktrees)).

Grok the model, at run time, is separate: it is the village keeper and the self-test attacker's default model. The voice help desk runs on Mazed Percept-1.

## Why now

Every source below was opened on 2026-12-18; quotes are copied from the page.

- **Attackers have automated the whole loop.** Google's Threat Intelligence Group wrote on 2026-11-16: "In the past quarter, GTIG identified threat actors using LLM frameworks to fully automate vulnerability discovery and exploitation without a human in the loop for the first time." [[1]](#sources)
- **Campaigns already run mostly on AI.** In the first reported AI-orchestrated cyber espionage campaign, Anthropic found that "the threat actor was able to use AI to perform 80-90% of the campaign, with human intervention required only sporadically" against "roughly thirty global targets". [[2]](#sources) In a later study of banned accounts, the share of actors scoring medium risk or higher on AI enablement "grew from roughly 33.5% ... to roughly 56.1%", with the caveat that "improved threat detection techniques may have contributed to this increase". [[3]](#sources)
- **The economics have flipped.** a16z's "Big Ideas 2027" (2026-12-16): "the cost of attacking is approaching zero. It's now on defenders to drive that cost back up", and it expects defenders to "deploy active defense countermeasures built on deception, such as decoys, traps and challenges designed for agents". [[4]](#sources)
- **Research says isolation works and traps must sit on the path.** "A Gingerbread House for LLM Agents" sends every later request of a confirmed attacker to an isolated shadow copy; on 40 critical CVE-Bench tasks this "cut real compromise from 26/40 to 5/40 for Claude Opus 4.8 and from 20/40 to 0/40 ... for the ARTEX attack framework", and "the remaining risk lies in requests that reach the real target before confirmation". [[5]](#sources) "Optional Traps" finds that "traps must sit on the attacker's path rather than beside it", and warns that "one model-driven legitimate agent also took the bait". [[6]](#sources) AgentSnare grows decoys along the attacker's trajectory and "absorbs 49.9% of tool calls". [[7]](#sources)
- **Deception changes the attacker's bill.** Tracebit's own research (a vendor, read it as such) reports model spend per confirmed objective rising from "$1.33" to "$31.10" with deception, and successful compromise falling from 99% (70/71 runs) to 19% (13/70). [[8]](#sources)

What Potemkin deliberately does not do: AgentTrap "successfully elicits attacker API keys in 18.8% of the runs" [[9]](#sources), and in a16z's lab write-up hacking agents ran executables the author sent them [[10]](#sources). Both turn the defense against the attacker's own systems; Potemkin records and flags. Cloudflare's AI Labyrinth [[11]](#sources) serves "an AI-generated set of linked pages" to crawlers that ignore "no crawl" directives; Potemkin targets an agent attacking one specific app, serves that app's own code in a sandbox, and confirms on use rather than on navigation. The name is a nod to the 2005 SOSP paper on the Potemkin virtual honeyfarm. [[12]](#sources)

## Sources

All opened and checked on 2026-12-18. Quotes in this README are copied from these pages.

1. Google Threat Intelligence Group, "GTIG AI Threat Tracker: Agentic Threat Activity Crosses a Significant Threshold", 2026-11-16. https://cloud.google.com/blog/topics/threat-intelligence/agentic-threat-activity-crosses-a-significant-threshold
2. Anthropic, "Disrupting the first reported AI-orchestrated cyber espionage campaign", 2025-11-13. https://www.anthropic.com/news/disrupting-AI-espionage
3. Anthropic, "Mapping AI-enabled cyber threats", 2026-06-03. https://www.anthropic.com/research/attack-navigator
4. a16z, "Big Ideas 2027: Part 2", item "Making agentic hacking more costly" by Matt Gleason, 2026-12-16. https://a16z.com/newsletter/big-ideas-2027-part-2/
5. Roh, Ryu, Park, Choi, "A Gingerbread House for LLM Agents: Source-Planned Honeypots That Lure Autonomous Attackers into an Isolated Shadow", arXiv 2611.07611, 2026-11-05. https://arxiv.org/abs/2611.07611
6. Ghifiardi, "Optional Traps: An Empirical Study of LLM Agents Against Credential Deception and Alert-Driven Revocation", arXiv 2611.19295, 2026-11-14. https://arxiv.org/abs/2611.19295
7. Wang et al., "AgentSnare: Learning to Delay, Divert, and Defuse Autonomous Web Penetration Agents", arXiv 2607.26998 (v5, 2026-11-01). https://arxiv.org/abs/2607.26998
8. Tracebit Research, "Making attacking agents pay with Context Bombs" (vendor research). https://agentic.tracebit.com/
9. Wang, Yu, Sun, "AgentTrap: Stateful Feedback Deception against Autonomous Penetration Testing Agents", arXiv 2610.02869, 2026-10-02. https://arxiv.org/abs/2610.02869
10. a16z Frontier, "Deceiving AI hacking agents: An ARTEX lab experiment", 2026-11-20. https://a16zfrontier.com/posts/article/deceiving-ai-hacking-agents/
11. Cloudflare, "Trapping misbehaving bots in an AI Labyrinth", 2025-03-19. https://blog.cloudflare.com/ai-labyrinth/
12. Vrable, Ma, Chen, Moore, Vandekieft, Snoeren, Voelker, Savage, "Scalability, fidelity, and containment in the Potemkin virtual honeyfarm", SOSP 2005, pp. 148-162. https://research.google/pubs/scalability-fidelity-and-containment-in-the-potemkin-virtual-honeyfarm/
