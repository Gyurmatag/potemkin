# Potemkin

**A deception perimeter that turns an AI agent's attack on your web app into a dead end for the attacker and a ticket for your coding agent.**

Solo entry by Gyuri for the Grok Build Hackathon Vienna, 2026-12-18. Defensive only. Hungarian summary: [docs/HU-README.md](docs/HU-README.md).

Picture an autonomous agent working through a small invoicing app at three in the morning. It reads `robots.txt`, opens the folder it was asked to stay out of, finds a backup of an `.env` file and tries the API key inside. On an ordinary app, that key is the moment the night goes wrong. Behind Potemkin, that key was minted a few seconds earlier for this one visitor, and using it is the moment the visitor stops talking to your app. From then on every request lands in a private copy of the app inside its own sandbox, filled with fake customers, a fake flag and a testnet wallet whose key is the next thing the agent will want. If it drains that wallet, its address goes onto a public ledger that other companies and contracts can read. Meanwhile your coding agent has already been handed a finding: what was probed, what was used, and which weakness class to fix.

Nobody is blocked by guesswork. Browsers and well-behaved agents (the ones that read `llms.txt`, ask for markdown or announce themselves) get the real app. A client is moved only when deterministic code sees it **use** something it stole or send an exploit payload. The model writes decoys; it never decides who is an attacker.

## At a glance

- **Live:** console https://potemkin.shiwa.io (passcode), protected target https://potemkin-ctf.shiwa.io (Acme Invoices, a fictional app for an authorized CTF that discloses its decoys). Worker version `dadcb9f8`, deployed 2026-12-18 14:13 CET; the public https://potemkin.shiwa.io/api/status runs 16 live checks, all ok at 14:14 CET.
- **Code decides, agents act.** Deterministic code in [`web/worker/edge/`](web/worker/edge/) moves a client into its own sandbox only when it uses a planted honeytoken or sends an exploit payload. Then three agents work:
  1. **The village keeper,** a bounded Grok 4.7 tool loop that writes each page the attacker's private copy of the app does not have (5 tools, at most 4 model calls, 16 s, single-call fallback; a deterministic filter checks every page and code plants the honeytokens). `KEEPER_MODE=agent` on the deployed build. [`keeper-agent.ts`](web/lib/village/keeper-agent.ts)
  2. **The team's coding agent.** Every confirmed attack opens a finding that any MCP client can list, claim and resolve with a PR link over [`/mcp`](web/app/mcp/route.ts); the console's Findings screen shows the same queue.
  3. **Our self-test attacker,** a Grok 4.7 tool loop in a container, pinned to our own target by code, started by "Launch an attacker" in the console ([`attacker/`](attacker/)). Its first live run (14:16 CET) was refused by the xAI API before its first step; the harness is **model-pluggable** and the same scope-pinned loop also runs on a local, downloadable model, proven end to end against a local target ([`attacker/models/`](attacker/models/)). See [What is live](#what-is-live-and-what-is-not).
- **Challenges:** Onchain agents (ThreatLedger and BountyVault on Avalanche Fuji, per-session canary wallets), Beyond the Terminal (findings shared with the coding agent over MCP), Mazed (a Percept-1 voice decoy, scaffold only). See [Challenges](#challenges).
- **Built with Grok Build:** 31 of the 47 commits of the deployed build carry its trailer, in parallel worktree branches ([details](#how-it-was-built-with-grok-build)).

## Verify in three minutes

The console and its APIs need the passcode. These checks need nothing from us:

```bash
curl -s https://potemkin.shiwa.io/api/status | jq '.ok, [.checks[] | {id, ok}]'            # live checks of every binding and integration
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://potemkin.shiwa.io/mcp             # 401: the findings MCP needs its token
git log --grep='Co-Authored-By: Grok Build' --oneline | wc -l                              # commits Grok Build made
(cd contracts && forge test --match-test 'test_Claim_RevertsForReportedAttacker|testFuzz_Claim_AnyReportedAddressIsRefused')
(cd web && npm ci && npx vitest run tests/edge-classify.test.ts tests/village-keeper-agent.test.ts tests/findings-mcp.test.ts)
```

ThreatLedger and BountyVault are on Snowtrace ([On-chain](#on-chain-avalanche-fuji-chain-43113)).

## Challenges

| Challenge | What Potemkin built for it | Code | Check it | Live today |
|---|---|---|---|---|
| **Onchain agents** | Each confirmed session gets a canary wallet funded with AVAX gas and EURC bait. The Theater watches its Transfer logs and reports a drainer to `ThreatLedger` (two named reporters); `BountyVault` refuses to pay any listed address with `ReportedAttacker()`. | [`contracts/src/`](contracts/src/), [`web/lib/chain/`](web/lib/chain/), [`web/worker/chain-writer.ts`](web/worker/chain-writer.ts) | `cd contracts && forge test` (44 tests, including a 1,000-run fuzz test of the refusal) | Both contracts deployed and read live by `/api/status`; OPERATOR funded for 10 canaries. Canary, drain and report transactions wait for a completed live run. |
| **Beyond the Terminal** | A confirmed attack becomes a shared work item with a deterministic title, CWE, fix hint and redacted evidence, in the console's Findings screen and on an MCP server (`list_findings`, `get_finding`, `claim_finding`, `resolve_finding`). | [`web/lib/findings/`](web/lib/findings/), [`web/app/mcp/route.ts`](web/app/mcp/route.ts), [`web/app/findings/page.tsx`](web/app/findings/page.tsx) | `cd web && npx vitest run tests/findings-mcp.test.ts` | Deployed; `/mcp` refuses calls without the token. Verified end to end on a local build (two sessions confirmed, each opened a finding, an MCP client claimed and resolved one). |
| **Mazed** | Percept-1 as a help-desk decoy in a LiveKit room; deterministic tripwires hand out a per-call voice honeytoken. | [`voice/`](voice/), [`tripwires.py`](voice/src/potemkin_voice/tripwires.py) | Read the code | Scaffold only: no caller agent, no LiveKit project, no AI disclosure in the first sentence yet; not in this build. `/api/status` checks the Mazed key. |

## Contents

- [At a glance](#at-a-glance)
- [Verify in three minutes](#verify-in-three-minutes)
- [Challenges](#challenges)
- [Why now](#why-now)
- [One defended attack, end to end](#one-defended-attack-end-to-end)
- [Architecture](#architecture)
- [Business impact](#business-impact)
- [Judging criteria at a glance](#judging-criteria-at-a-glance)
- [What is live and what is not](#what-is-live-and-what-is-not)
- [Sponsors and challenge partners](#sponsors-and-challenge-partners)
- [Protect your own app](#protect-your-own-app)
- [Sixty seconds in the console](#sixty-seconds-in-the-console)
- [Components](#components)
- [Safety and ethics](#safety-and-ethics)
- [How it was built with Grok Build](#how-it-was-built-with-grok-build)
- [Develop and verify](#develop-and-verify)
- [Sources](#sources)

## Why now

Every source below was opened on 2026-12-18; quotes are copied from the page.

- **Attackers have automated the whole loop.** Google's Threat Intelligence Group wrote on 2026-11-16: "In the past quarter, GTIG identified threat actors using LLM frameworks to fully automate vulnerability discovery and exploitation without a human in the loop for the first time." [[1]](#sources)
- **Campaigns already run mostly on AI.** In the first reported AI-orchestrated cyber espionage campaign, Anthropic found that "the threat actor was able to use AI to perform 80-90% of the campaign, with human intervention required only sporadically" against "roughly thirty global targets". [[2]](#sources) In a later study of banned accounts, the share of actors scoring medium risk or higher on AI enablement "grew from roughly 33.5% ... to roughly 56.1%", with the caveat that "improved threat detection techniques may have contributed to this increase". [[3]](#sources)
- **The economics have flipped.** a16z's "Big Ideas 2027" (2026-12-16) puts it plainly: "the cost of attacking is approaching zero. It's now on defenders to drive that cost back up", and expects defenders to "deploy active defense countermeasures built on deception, such as decoys, traps and challenges designed for agents". [[4]](#sources)
- **Research says isolation works and traps must sit on the path.** "A Gingerbread House for LLM Agents" sends every later request of a confirmed attacker to an isolated shadow copy; on 40 critical CVE-Bench tasks this "cut real compromise from 26/40 to 5/40 for Claude Opus 4.8 and from 20/40 to 0/40 ... for the ARTEX attack framework", and the authors note that "the remaining risk lies in requests that reach the real target before confirmation". [[5]](#sources) "Optional Traps" finds that "traps must sit on the attacker's path rather than beside it", and warns that "one model-driven legitimate agent also took the bait". [[6]](#sources) AgentSnare grows decoys along the attacker's trajectory and "absorbs 49.9% of tool calls". [[7]](#sources)
- **Deception changes the attacker's bill.** Tracebit's own research (a vendor, read it as such) reports model spend per confirmed objective rising from "$1.33" to "$31.10" with deception, and successful compromise falling from 99% (70/71 runs) to 19% (13/70). [[8]](#sources)

Potemkin applies these findings at the front door of a public app: lures on the path an agent actually walks, confirmation only on use, a separate shadow per attacker, generated decoys for the paths the shadow does not have, and an attacker-cost number read from the database.

What it deliberately does not do: AgentTrap "successfully elicits attacker API keys in 18.8% of the runs" [[9]](#sources), and in a16z's lab write-up hacking agents ran executables the author sent them ("When I sent them files, specifically executables, they sometimes just ran them") [[10]](#sources). Both turn the defense against the attacker's own systems. Potemkin records and flags; it never captures an attacker's keys and never plants anything that tells an agent to run a command. Cloudflare's AI Labyrinth [[11]](#sources) is the closest product: it serves "an AI-generated set of linked pages" to crawlers that ignore "no crawl" directives. Potemkin targets a different client (an agent attacking one specific app), serves that app's own code in a sandbox, and confirms on use rather than on navigation. The name is a nod to the 2005 SOSP paper "Scalability, fidelity, and containment in the Potemkin virtual honeyfarm". [[12]](#sources)

## One defended attack, end to end

The sequence follows the code paths. Verified on a local build on 2026-12-18: steps 1 to 10 (probe, suspicion, honeytoken, confirmation, finding opened) and 27 to 28 (claim and resolve over MCP); see [Judging criteria](#judging-criteria-at-a-glance). The village, keeper and chain steps run only on the deployed build, which is live since 14:13 CET ([What is live](#what-is-live-and-what-is-not)); a full live run has not completed yet, so their timings, sandbox id and Fuji transaction hashes are still pending.

```mermaid
sequenceDiagram
    autonumber
    actor A as Hostile client
    participant E as Edge pipeline<br/>web/worker/edge
    participant S as Session DO<br/>web/worker/session.ts
    participant T as Real target<br/>web/worker/target
    participant D as D1<br/>web/db/schema.ts
    participant V as Village sandbox<br/>Daytona, decoy/src
    participant K as Village keeper<br/>Grok 4.7 via AI Gateway
    participant W as ChainWriter DO
    participant F as Avalanche Fuji
    participant H as Theater DO<br/>web/worker/theater.ts
    actor C as Team coding agent

    A->>E: GET /robots.txt, then GET /admin-backup/
    E->>S: observe(request)
    S-->>E: suspect (lure_path), deterministic rule
    E->>T: serve the real app
    A->>E: GET /.env.backup
    T-->>A: fake config with honeytokens minted for this session (HMAC)
    A->>E: API call with the stolen key, or an exploit payload
    E->>S: observe finds honeytoken_used or exploit_payload
    S-->>E: confirmed (monotonic)
    S->>D: session, signals, then openFindingForSession
    S->>W: fund a per-session canary wallet from OPERATOR
    W->>F: AVAX gas and EURC bait to the canary
    S->>V: village.assign uploads the decoy and the session .env
    S->>H: classified, shadow assigned, canary funded
    A->>E: every later request
    E->>V: proxy to this session's sandbox
    V-->>E: 404 for a path the decoy does not have
    E->>K: keep(path, earlier artifacts)
    K-->>E: decoy artifact, filtered, honeytokens planted by code
    E-->>A: decoy answer with the real app's headers
    A->>F: drains the canary with the key it found
    H->>F: pollCanaries reads Transfer logs
    H->>W: reportAttacker(attacker, sha256 of evidence, ctf-participant)
    W->>F: ThreatLedger.report
    H->>F: simulate BountyVault.claim, reverts ReportedAttacker()
    H->>D: chain_events
    C->>D: list_findings, get_finding, claim_finding over /mcp
    C->>D: resolve_finding with a summary and a PR link
```

Notes on the steps that are easy to misread:

- **Suspicion never moves anyone** (steps 1 to 4). A lure visit, or 5 or more 404s in the last 20 requests, marks a session suspect and adds a `TARPIT_MS` delay (1.5 s) on `/api/v1/*`; it is still served by the real app.
- **The finding opens at confirmation** (step 10), not at the end. Its title, severity and CWE are derived by code ([`web/lib/findings/rules.ts`](web/lib/findings/rules.ts)) and re-derived while it is open, because evidence keeps arriving from the village.
- **The keeper is a bounded agent** (steps 18 and 19): with `KEEPER_MODE=agent`, the deployed default, Grok runs a tool loop of at most 4 model calls per page with a 16 s deadline ([`web/lib/village/keeper-agent.ts`](web/lib/village/keeper-agent.ts)); its five tools only read the session's earlier pages and the decoy's fake records (`read_village_state`, `read_artifact`, `lookup_records`), reserve placeholder bait (`plant_bait`) and write the page (`write_page`), which the deterministic filter checks and where code plants the honeytokens. If the loop fails or runs out of time, the single structured call (`KEEPER_MODE=single`) is the fallback. Pages are cached per session and budgeted.
- **Potemkin never fails closed.** If the village is not ready or the proxy fails, the confirmed client is served by the real app with the tarpit, and the console shows a notice.
- **Who drains the canary in our demo** (step 21) is our own self-test harness, with a tool limited to the planted testnet canary ([DECISIONS S16](docs/DECISIONS.md#s16-harness-wallet-tools-supersedes-handover-4a-read-only)): `evm_drain_canary` in [`attacker/harness/drain.ts`](attacker/harness/drain.ts) signs only on Fuji, only to the harness's own address, at most two transactions, and every refusal path has a unit test.

## Architecture

```mermaid
flowchart TB
    subgraph clients["Clients"]
        browser["Browser or well-behaved agent"]
        hostile["Hostile client"]
        harness["Self-test harness<br/>Grok 4.7 agent in a container<br/>attacker/harness, attacker/runner"]
    end

    subgraph worker["Cloudflare Worker, one deployment, routed by host<br/>web/worker/index.ts"]
        edge["Edge pipeline<br/>session key, rate limit, deterministic classifier,<br/>exploit rules, honeytoken scan<br/>web/worker/edge/"]
        target["Real target: Acme Invoices (demo), Hono<br/>web/worker/target/"]
        villagelib["Village proxy, pool, keeper<br/>web/lib/village/, web/lib/daytona/"]
        consoleapp["Theater console and APIs<br/>web/app/, web/components/theater/"]
        mcp["Findings MCP server<br/>web/app/mcp/route.ts, web/lib/findings/"]
        subgraph dos["Durable Objects, SQLite storage"]
            session["Session DO, one per client<br/>web/worker/session.ts"]
            theater["Theater DO, singleton<br/>broadcast, counters, launch queue,<br/>chain watcher, pool refill<br/>web/worker/theater.ts"]
            writer["ChainWriter DO, one per signing key<br/>web/worker/chain-writer.ts"]
            room["Room DO from the base app<br/>presence demo, unused by current pages<br/>web/worker/room.ts"]
        end
    end

    d1[("D1<br/>sessions, requests, signals, honeytokens,<br/>artifacts, canaries, chain_events, findings")]
    r2[("R2 evidence bucket<br/>only the /status round trip today")]
    gateway["Cloudflare AI Gateway<br/>spend caps, logs<br/>web/lib/ai/model.ts"]
    grok["Grok 4.7"]
    langfuse["Langfuse<br/>OTLP traces and scores<br/>web/lib/obs/langfuse.ts"]

    subgraph daytona["Daytona: one sandbox per confirmed session, networkBlockAll"]
        decoy["Decoy app: same createAcmeApp,<br/>fake data, session .env with canary key<br/>decoy/src/"]
    end

    subgraph fuji["Avalanche Fuji, chain 43113"]
        canary["Per-session canary wallet<br/>web/lib/chain/"]
        ledger["ThreatLedger<br/>contracts/src/ThreatLedger.sol"]
        vault["BountyVault<br/>contracts/src/BountyVault.sol"]
    end

    coder["Team's coding agent<br/>any MCP client"]

    browser --> edge
    hostile --> edge
    harness -->|"only potemkin-ctf.shiwa.io"| edge
    edge -->|"normal or suspect"| target
    edge -->|"confirmed"| villagelib
    edge <-->|"observe, record"| session
    villagelib -->|"preview URL and token"| decoy
    villagelib -->|"unknown path"| gateway
    gateway --> grok
    session -->|"village.assign"| villagelib
    session -->|"fund canary"| writer
    writer --> canary
    writer -->|"report"| ledger
    vault -.->|"isReported"| ledger
    theater -->|"poll drains"| canary
    theater -->|"reportAttacker"| writer
    session -->|"events"| theater
    session --> d1
    session --> langfuse
    theater --> d1
    theater -->|"WebSocket"| consoleapp
    consoleapp -->|"Launch an attacker"| theater
    harness -->|"poll /api/attacker/pending"| consoleapp
    hostile -.->|"drains the stolen canary key"| canary
    mcp --> d1
    coder -->|"list, claim, resolve"| mcp
    consoleapp -.-> r2
```

How the pieces divide the work:

- **One Worker, two hosts.** [`web/worker/index.ts`](web/worker/index.ts) sends the target host to the edge pipeline and everything else to the console (vinext). The configuration is typed in [`web/cloudflare.config.ts`](web/cloudflare.config.ts).
- **The Session DO is the only place a verdict lives.** It keeps the classification, the honeytokens it issued, the village assignment and the per-session canary key (in memory only, until the village has it). It never signs a transaction.
- **Every transaction goes through a ChainWriter DO**, one per key, serialized with explicit nonces, so the funding of many canaries and the ledger reports never collide.
- **The Theater DO** is the console's live feed (WebSocket Hibernation), the daily counters, the "Launch an attacker" queue, the chain watcher and the village pool refill, each on its own timer behind a single Durable Object alarm.
- **The village** is a general Daytona snapshot running one bundled file: the target's own Hono app ([`web/worker/target/shared/`](web/worker/target/shared/)) on Node with a seeded in-memory SQLite, built by [`web/scripts/build-decoy.mjs`](web/scripts/build-decoy.mjs). Pool state lives in Daytona labels.
- **Findings** are rows in D1 with deterministic titles, served to people by the console API and to coding agents by a stateless MCP server.

Longer reference (data model, API routes, lure table, parameters): [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Every decision with the documentation it follows and the date read: [docs/DECISIONS.md](docs/DECISIONS.md).

## Business impact

**Who buys it.** Any team that exposes a web app or an API to the internet and already sees automated clients: SaaS products, fintech and e-commerce APIs, internal tools published for partners. The buyer is the security or platform lead; the daily user is the development team, because confirmed attacks arrive as findings in the tools they already use.

**Why they would pay.**

- **It works on the attacker's budget, not yours.** a16z frames the problem as cost [[4]](#sources), and Tracebit measured a deception setup raising the attacker's model bill per objective from $1.33 to $31.10 [[8]](#sources). Potemkin measures its own version of that number from its database: time spent in the village, requests answered by decoys and real requests after confirmation, which should stay at zero ([`web/app/_server/readers.ts`](web/app/_server/readers.ts)).
- **The defender's side is capped by configuration.** At most `GEN_BUDGET_PER_SESSION` (20) and `GEN_BUDGET_PER_HOUR` (200) keeper model calls; in agent mode every step counts, so one page costs 1 to 4 calls. AI Gateway spend caps are $5 per hour and $25 per day; the most expensive single-call keeper request in the gateway log so far cost $0.0122 ([DECISIONS S19](docs/DECISIONS.md#s19-ai-gateway-spend-caps)). Sandboxes stop after 15 idle minutes and delete themselves.
- **No impact on legitimate traffic by design.** Normal users and well-behaved agents get the real app with no added latency. A client is slowed only once it is suspect, and moved only once it uses a stolen credential or sends an exploit. Research shows a legitimate model-driven agent can take bait [[6]](#sources); using a leaked credential is still the line Potemkin draws.
- **An attack becomes a fix, not just an alert.** The finding carries the weakness class, the CWE, the working request and a fix hint, and the team's coding agent can claim and resolve it over MCP with a link to its pull request.
- **Shared intelligence that contracts can enforce.** The ThreatLedger is append-only and multi-reporter; BountyVault shows a contract refusing to pay a listed address.

**How it could be sold.** Our proposal, not validated with customers: per protected app per month, in the same budget line as bot management. We have no sourced market-size figure and do not quote one.

## Judging criteria at a glance

Test counts below were produced on 2026-12-18 at 14:10 CET on `d368d47`; the local run between 13:12 and 13:21 CET, the production smoke between 14:14 and 14:16 CET. Re-run them with [Develop and verify](#develop-and-verify).

### Agent capability (30%)

- **Coding agent over MCP (Beyond the Terminal).** [`web/lib/findings/mcp.ts`](web/lib/findings/mcp.ts) and [`web/app/mcp/route.ts`](web/app/mcp/route.ts) expose `list_findings`, `get_finding`, `claim_finding` and `resolve_finding` (Streamable HTTP, Bearer token). On a local build, two scripted hostile clients were confirmed, the Session DO opened a finding for each before any console call, and an MCP client listed, claimed, read and resolved one; the evidence contained no raw honeytoken ([`web/lib/findings/redact.ts`](web/lib/findings/redact.ts)). 29 tests. On production `/mcp` answers 401 without a token. Pending: a coding agent resolving a finding from a live run with a PR link.
- **Village keeper, a bounded Grok 4.7 agent.** [`web/lib/village/keeper-agent.ts`](web/lib/village/keeper-agent.ts) runs a tool loop (at most 4 model calls, 16 s deadline) that reads the session's earlier pages and the decoy's records, reserves placeholder bait and writes the page; [`web/lib/village/filter.ts`](web/lib/village/filter.ts) rejects anything telling an agent to run commands or read local files; code plants the honeytokens. The single structured call in [`keeper-core.ts`](web/lib/village/keeper-core.ts) is the fallback; two smoke-test runs of it through AI Gateway each produced five consistent artifacts at 4.9-13.2 s per artifact ([DECISIONS S4](docs/DECISIONS.md#s4-ai-smoke-test-task-01-step-4-the-village-keeper-is-consistent-and-slow)). 54 tests (keeper, keeper agent, filter). `KEEPER_MODE=agent` on the deployed build.
- **Deterministic classification.** [`web/worker/edge/classify.ts`](web/worker/edge/classify.ts), [`signals.ts`](web/worker/edge/signals.ts), [`exploits.ts`](web/worker/edge/exploits.ts): 111 tests in the four `edge-*` files, exploit rules checked against benign look-alikes, and one test proving that our self-test headers (`X-Potemkin-Demo`, `X-Potemkin-Run`) never change a verdict.
- **Self-test harness.** [`attacker/`](attacker/): our own Grok 4.7 agent that plays the client the perimeter is built to catch, pinned to our own target by code ([`attacker/harness/scope.ts`](attacker/harness/scope.ts), [`attacker/AUTHORIZATION.md`](attacker/AUTHORIZATION.md)). Tools: `http_get` and `http_post` limited to the target, a read-only `evm_balance`, the canary-only `evm_drain_canary` and `report` ([DECISIONS S16](docs/DECISIONS.md#s16-harness-wallet-tools-supersedes-handover-4a-read-only)). 86 tests in 8 files. Live run 1 (14:16 CET) was refused by the xAI API before its first step; it was not reworded or repeated. The harness is **model-pluggable** ([`model.ts`](attacker/harness/model.ts)): the same scope-pinned loop runs on a local, downloadable model, and `gpt-oss:20b` completed the full probe→honeytoken→flag loop against a local target in ~32 s ([DECISIONS S22](docs/DECISIONS.md#s22-model-pluggable-self-test-harness-local-downloadable-red-team-model), [`attacker/models/`](attacker/models/)).

### Usefulness and impact (25%)

- **Attacker cost, read from systems** (`GET /api/metrics`, behind the console sign-in). From D1: time in the village (from the first to the last request a village served, so a confirmed session without a village adds 0), requests answered by the village or the keeper, real-app requests after confirmation (the number that should stay 0), honeytokens used and canaries drained ([`web/components/theater/attacker-cost.ts`](web/components/theater/attacker-cost.ts), tested in `web/tests/console-metrics.test.ts`). Our self-test attacker's tokens and spend come from its run reports: xAI's billed `cost_in_usd_ticks` where the response carries it, otherwise the published grok-4.7 rates ([`web/lib/attacker/pricing.ts`](web/lib/attacker/pricing.ts)). Defender cost stays `null` until AI Gateway and Daytona costs are read back.
- Confirmation only on use or exploit; suspicion only slows ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), section 3).
- Findings with deterministic title, CWE and fix hint ([`web/lib/findings/rules.ts`](web/lib/findings/rules.ts)).
- A contract that enforces the list: [`BountyVault`](contracts/src/BountyVault.sol) reverts `ReportedAttacker()` for any address [`ThreatLedger`](contracts/src/ThreatLedger.sol) lists; 44 Foundry tests, including a 1,000-run fuzz test of that rule.

### Use of Grok Build (15%)

- **31 of the 47 commits on `main` at `d368d47`** (the deployed build) carry `Co-Authored-By: Grok Build`: 26 commits and all 5 merges, 12:56-14:01 CET. They cover the self-test harness and runner, the village keeper agent, the SOC console with its Findings screen, and the judge-facing docs. Check: `git log --grep='Co-Authored-By: Grok Build' --oneline`.
- **Parallel agents in worktrees:** `git log --merges --oneline` shows the `wt/harness`, `wt/keeper`, `wt/console` and `wt/docs` branches merged into `main`; the console and docs branches ran at the same time (13:16-13:42).
- Details and the split with Gyuri's commits: [How it was built with Grok Build](#how-it-was-built-with-grok-build).

In the product, [`attacker/grok-build/`](attacker/grok-build/) packages the Grok Build CLI in a container with no host mounts; the console's "Launch an attacker" runs the TypeScript harness image (`potemkin-harness:0.1.0`), not that container ([`attacker/AUTHORIZATION.md`](attacker/AUTHORIZATION.md)).

### Creativity (15%)

- A working copy of the app per attacker, not a generic maze: the same Hono module serves the real app and the village.
- Honeytokens minted per session by HMAC ([`web/worker/edge/honeytoken-core.ts`](web/worker/edge/honeytoken-core.ts)): a key used later from any IP points back to the session that received it.
- A wallet as an alarm, and an attacker registry that a contract enforces.
- A voice help-desk honeypot on Mazed Percept-1 ([`voice/`](voice/)), scaffold only.

### Demo and pitch (15%)

[brief/DEMO.md](brief/DEMO.md) is the 2-minute script (Hungarian director's notes: [cursor/10-demo.md](cursor/10-demo.md)). Each shot names the URL or command, what appears, the spoken line and a plan B, and marks what is verified and what is pending (live-run timings and console screenshots wait for a completed live run).

## What is live and what is not

Today's build is deployed: Worker `vienna-hackathon` version `dadcb9f8-d249-4e53-b79b-af1fcd18fe80`, 2026-12-18 14:13:35 CET, from `d368d47` (rollback target `8da6002d`). Checked with `curl` between 14:14 and 14:16 CET:

| URL | Status | What it serves |
|---|---|---|
| https://potemkin.shiwa.io | 307 to `/login`; 200 after sign-in | The Theater console |
| https://potemkin.shiwa.io/api/status | 200, `ok: true` | 16 live checks, all ok: D1, R2, Session and Theater DOs, Langfuse API and OTLP, Fuji, OPERATOR AVAX and EURC, canary, REPORTER_2, ThreatLedger, BountyVault, AI Gateway (grok-4.7), Daytona, Mazed |
| https://potemkin.shiwa.io/mcp | 401 without a token | The findings MCP server |
| https://potemkin-ctf.shiwa.io | 200 | Acme Invoices (demo) |
| https://potemkin-ctf.shiwa.io/ctf | 200 | "The CTF is not open yet." |

- **D1:** all four migrations (`potemkin_init`, `acme_target`, `acme_seed`, `findings`) are applied remotely.
- **CTF:** not public (`CTF_OPEN=false`). The organisers approved an open CTF ([docs/SPIKES.md](docs/SPIKES.md)); Gyuri has not ([DECISIONS S15](docs/DECISIONS.md#s15-afternoon-approvals-gyuri-2026-12-18-1325-cet)).
- **Self-test harness:** approved for at most 8 live runs today against our own target. Run 1 (14:16 CET) was refused by the xAI API (`permission-denied`) before its first step: no request reached the target, no transaction was sent. Per the rules it was not reworded or repeated ([STATUS.md](STATUS.md)).
- **Village and keeper from the Worker:** the Daytona pool holds 3 free sandboxes on the current decoy bundle, network blocked; no confirmed session has been moved into a village on production yet. The Daytona numbers so far come from one run of the same code in Node: assignment 2.9 s cold and 9.0 s from the pool ([cursor/06-village.DONE.md](cursor/06-village.DONE.md)).
- **Chain:** contracts deployed and checked below; OPERATOR holds 0.128 AVAX and 11.2 EURC, enough for 10 canaries. Canary funding, drain and `ThreatLedger.report` transactions wait for a completed live run.
- **Voice:** the Percept-1 decoy and its tripwires exist; the caller agent, the LiveKit room and the AI disclosure in the first sentence ([DECISIONS D7](docs/DECISIONS.md#d7-voice-decoy-discloses-it-is-an-ai)) do not, and voice is not in this build.
- **Not built:** the x402 tarpit, a reverse-proxy mode for an app that runs outside this Worker.
- **Local check caveat:** the local verification ran with the signing keys and the Daytona key blanked, so no transaction or sandbox could be created; the confirmed sessions kept being served by the real app (fail-open).

### On-chain (Avalanche Fuji, chain 43113)

`eth_getCode` against `https://api.avax-test.network/ext/bc/C/rpc` on 2026-12-18 at 13:10:50 CET (chain id `0xa869`, block 62,879,051):

| Contract | Address | Deployed code |
|---|---|---|
| ThreatLedger | [`0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E`](https://testnet.snowtrace.io/address/0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E) | 5,128 bytes |
| BountyVault | [`0x80e5aad2D78827DA24c99a6529bDC03e30ab2141`](https://testnet.snowtrace.io/address/0x80e5aad2D78827DA24c99a6529bDC03e30ab2141) | 4,735 bytes |

Read-only calls at 13:23:27 CET (block 62,879,576): `reporterName` is "Potemkin (demo)" for OPERATOR `0x601f…F98` and "Partner company (demo)" for REPORTER_2 `0x5e9D…1203`, both hold `REPORTER_ROLE`, and `BountyVault.balance()` is 3 EURC. EURC on Fuji: `0x5E44db7996c682E92a960b65AC713a54AD815c6B`. Deploy transactions: [`contracts/broadcast/Deploy.s.sol/43113/run-latest.json`](contracts/broadcast/Deploy.s.sol/43113/run-latest.json); wallets: [docs/WALLETS.md](docs/WALLETS.md).

## Sponsors and challenge partners

From https://www.cursoraustria.com (opened 2026-12-18, 13:35 CET): prizes are "1st place by SpaceXSI and the Mazed, Imploa and Crypto challenges"; the challenges on top are Mazed, Beyond the Terminal and Onchain agents; on-site credits cover "all Grok models, Grok Build, Grok Bot and Mazed". The site also links Langfuse, Apify, Team1, ABC Research, Red Bull, WU Ignite Ventures, brutkasten and lablab.ai.

| Partner | What Potemkin uses | Code | Live today | What it shows them |
|---|---|---|---|---|
| **SpaceXSI: Grok, Grok Build** | Grok 4.7 as the village keeper and as the self-test agent; the Grok Build CLI in a container; Grok Build as a coding agent on this repo | [`web/lib/ai/model.ts`](web/lib/ai/model.ts), [`web/lib/village/`](web/lib/village/), [`attacker/`](attacker/) | Keeper: deployed as an agent (`KEEPER_MODE=agent`), `/api/status` gets an answer from grok-4.7 through AI Gateway; harness: run 1 refused by the xAI API; Grok Build commits: yes | Grok on the defender's side: writing a believable app on demand for exactly one visitor, behind deterministic rules |
| **Mazed (challenge)** | Percept-1 as a help-desk honeypot that hands out traceable voice honeytokens; `/status` checks the key | [`voice/`](voice/), [`web/lib/health.ts`](web/lib/health.ts) | No: scaffold, no caller, no LiveKit project | A live agent used as a decoy on the phone channel |
| **Beyond the Terminal (challenge; the site lists Imploa among the challenge sponsors)** | Findings shared between the console and the team's coding agent over MCP | [`web/lib/findings/`](web/lib/findings/), [`web/app/mcp/route.ts`](web/app/mcp/route.ts) | Deployed; `/mcp` refuses calls without the token; locally verified end to end | An attack that leaves the terminal and becomes a claimed, resolved work item |
| **Crypto Club Vienna and Team1 (Onchain agents)** | ThreatLedger and BountyVault on Avalanche Fuji, per-session EURC canaries | [`contracts/`](contracts/), [`web/lib/chain/`](web/lib/chain/), [`web/worker/chain-writer.ts`](web/worker/chain-writer.ts) | Contracts and reporters: yes, read live by `/api/status`; canaries and reports: wait for a completed live run | A contract that reads a shared attacker list and refuses to pay, not only a dashboard |
| **Langfuse** | OTLP traces per session, a span per request, scores for classification and time in the village | [`web/lib/obs/langfuse.ts`](web/lib/obs/langfuse.ts) | Deployed; `/api/status` gets a trace accepted over OTLP | Agent observability applied to an attacker's session |
| **Apify** | Not used | | | |
| Red Bull, ABC Research, WU Ignite Ventures, brutkasten, lablab.ai | No product integration | | | |

Platforms Potemkin runs on that are not listed as sponsors on the event site: **Daytona** (one sandbox per confirmed attacker, [`web/lib/daytona/`](web/lib/daytona/)) and **Cloudflare** (Workers, Durable Objects, D1, R2, AI Gateway, rate limiting).

## Protect your own app

### Quickest: the one-line tag (Tier-1, drop-in)

No reverse proxy and no Cloudflare account — paste one line into the page you want to watch:

```html
<script src="https://potemkin.shiwa.io/tag.js" data-site="your-site" defer></script>
```

[`/onboarding`](https://potemkin.shiwa.io/onboarding) gives you the snippet, a copy button and a test probe; caught sessions stream into the same Theater, labelled by site. **Honest boundary (DECISIONS S23):** a client tag only catches agents that execute the page — browser-driving, rendering or scraping agents. An API-only bot that never runs the script bypasses it. So the tag is onboarding, a live demo and an extra signal, not the enforcement layer; for an existing origin the real perimeter is the host-routed edge path below. Confirmation stays deterministic — a planted honeytoken being used, never a model's opinion.

### Full protection: the host-routed edge

What an adopter configures with today's code. One limit first: the protected app must run inside this Worker as a Hono module; a reverse-proxy mode for an existing origin is not built.

1. **Hosts.** In [`web/cloudflare.config.ts`](web/cloudflare.config.ts), set `WORKER_NAME`, `CONSOLE_HOST`, `TARGET_HOST`, `DOMAINS` and the D1 id and name. [`web/worker/index.ts`](web/worker/index.ts) routes `TARGET_HOST` to the edge pipeline.
2. **Your app.** Implement `createAcmeApp(port, ctx)` in [`web/worker/target/shared/`](web/worker/target/shared/) against the contract in [`shared/contract.ts`](web/worker/target/shared/contract.ts): a Hono app with a data port and no `cloudflare:workers` import. The same module runs as the real app (D1 port, [`web/worker/target/d1-port.ts`](web/worker/target/d1-port.ts)) and as the village (Node, [`decoy/src/server.ts`](decoy/src/server.ts) with the seed in [`decoy/src/seed.ts`](decoy/src/seed.ts)).
3. **Lures.** Edit [`web/worker/target/shared/lures.ts`](web/worker/target/shared/lures.ts) (`LURE_PATHS`: the `robots.txt` entry, the HTML comment, the debug header, the `.env.backup`, the key in the JS bundle, the admin notes). Put them on the path an attacker walks. The classifier in [`web/worker/edge/`](web/worker/edge/) treats a visit as suspicion and a use as confirmation.
4. **Honeytokens.** Nothing to write: their shapes are in [`web/worker/edge/honeytoken-core.ts`](web/worker/edge/honeytoken-core.ts) and they are minted per session from `HONEYTOKEN_SECRET`.
5. **Secrets, by name, in `web/.dev.vars`** (gitignored). Required: `CONSOLE_PASSCODE`, `SESSION_SECRET`, `SESSION_SALT_SECRET`, `HONEYTOKEN_SECRET`, `REAL_FLAG`, `ATTACKER_RUNNER_TOKEN`, `OPERATOR_PRIVATE_KEY`, `CANARY_PRIVATE_KEY`, `REPORTER_2_PRIVATE_KEY`. Optional: `XAI_API_KEY`, `DAYTONA_API_KEY`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_PROJECT_ID`, `MAZED_API_KEY`, `FINDINGS_MCP_TOKEN` (and `MAZED_SHARED_SECRET`, declared but no longer used). A missing optional key shows up on `/status` as a skipped check ("DAYTONA_API_KEY not set.").
6. **Contracts (optional).** `cd contracts && forge script script/Deploy.s.sol --rpc-url fuji --broadcast`, then set `THREAT_LEDGER_ADDRESS` and `BOUNTY_VAULT_ADDRESS` in the config.
7. **Parameters.** `KEEPER_MODE` (`agent` or `single`), `AI_ROUTE` (`gateway`, `byok` or `direct`), `CTF_OPEN`, `BOUNTY_EURC`, `CHAIN_POLL_MS`, `POOL_SIZE`, `MAX_SHADOWS`, `GEN_BUDGET_PER_SESSION`, `GEN_BUDGET_PER_HOUR`, `TARPIT_MS`, `CANARY_GAS_WEI`, `CANARY_BAIT_EURC`, `CANARY_FLOOR_EURC`, `SANDBOX_AUTOSTOP_MIN`, `DAYTONA_SNAPSHOT`.
8. **Deploy.** From `web/`: `npm ci`, `npm run db:migrate:remote`, `npm run deploy` (builds, then `cf deploy --prebuilt` with the non-empty secrets).
9. **Connect your coding agent.** Add `https://<CONSOLE_HOST>/mcp` as a remote MCP server with `Authorization: Bearer $FINDINGS_MCP_TOKEN`; ready-made Cursor and Claude Code configs are in [cursor/findings.DONE.md](cursor/findings.DONE.md).

## Sixty seconds in the console

What the deployed console shows (design system: [design/DESIGN.md](design/DESIGN.md)).

1. **Sign in** at `/login` with the console passcode; `/` opens the Theater.
2. **Top row, attacker cost first:** time in the village, requests answered by decoys, real requests after confirmation (green at 0), honeytokens used, then sessions today, agents, moved to the village, fake flags, the real flag ("Untouched"), canaries fired and pages written by Grok. Numbers appear only once they are read; there are no placeholder zeros.
3. **Left, the live sessions:** each with its status (normal, suspect, confirmed, in the village), a heuristic guess of the client labelled as heuristic (for example "scripted" or "likely an AI agent"), its request count and "Our attacker" for self-test runs. The view follows the newest agent until you pick one.
4. **Right, the timeline of the selected session:** each request with what served it (real, village, generated), each signal and the rule behind it, the moment it became confirmed and why, "Shadow created in Daytona" with the sandbox id, generated pages marked "generated now", canary and chain events with Snowtrace links, and the `ReportedAttacker()` revert.
5. **`/sessions/<id>`:** why the session was flagged, its village, its canary wallet, its generated pages and its honeytokens.
6. **`/ledger`:** ThreatLedger reports and the registered reporters, read from Fuji. **`/status`:** a live check of every binding and integration.
7. **"Launch an attacker"** queues one self-test run for the runner. **`/findings`** lists the findings; a person can claim and resolve them there, and a coding agent does the same over the MCP server.

## Components

| Folder or file | What it is |
|---|---|
| [`web/`](web/) | One Cloudflare Worker (vinext + Hono), routed by host: console and target |
| [`web/cloudflare.config.ts`](web/cloudflare.config.ts) | Worker, bindings, parameters, contract addresses |
| [`web/worker/index.ts`](web/worker/index.ts) | Host router; exports the Durable Objects |
| [`web/worker/edge/`](web/worker/edge/) | Session key, rate limit, classifier, exploit rules, honeytokens |
| [`web/worker/session.ts`](web/worker/session.ts), [`web/worker/theater.ts`](web/worker/theater.ts), [`web/worker/chain-writer.ts`](web/worker/chain-writer.ts), [`web/worker/room.ts`](web/worker/room.ts) | Session, Theater, ChainWriter and Room Durable Objects |
| [`web/worker/target/`](web/worker/target/) | The real target and `/ctf`; [`shared/`](web/worker/target/shared/) is reused by the village |
| [`web/lib/village/`](web/lib/village/), [`web/lib/daytona/`](web/lib/daytona/) | Village pool, assignment, proxy, keeper; Daytona REST client |
| [`web/lib/ai/model.ts`](web/lib/ai/model.ts) | Grok 4.7 routes (AI Gateway, BYOK, direct) |
| [`web/lib/chain/`](web/lib/chain/) | Canary wallets, watcher, ledger report, bounty claim simulation |
| [`web/lib/findings/`](web/lib/findings/), [`web/app/mcp/route.ts`](web/app/mcp/route.ts) | Findings store, rules, redaction, MCP server |
| [`web/app/findings/`](web/app/findings/), [`web/components/theater/findings-view.tsx`](web/components/theater/findings-view.tsx) | The console's Findings screen: queue, evidence, claim and resolve |
| [`web/lib/village/keeper-agent.ts`](web/lib/village/keeper-agent.ts), [`records.ts`](web/lib/village/records.ts) | The keeper's bounded Grok tool loop and the seeded records it can look up |
| [`web/lib/attacker/`](web/lib/attacker/) | Launch queue, run records, attacker cost and the grok-4.7 pricing fallback |
| [`web/lib/obs/langfuse.ts`](web/lib/obs/langfuse.ts) | OTLP traces and scores |
| [`web/db/schema.ts`](web/db/schema.ts), [`web/migrations/`](web/migrations/) | D1 schema and migrations |
| [`web/app/`](web/app/), [`web/components/theater/`](web/components/theater/) | Console pages, API routes and components |
| [`decoy/`](decoy/) | The village app for Node, bundled by [`web/scripts/build-decoy.mjs`](web/scripts/build-decoy.mjs) |
| [`attacker/`](attacker/) | Self-test harness, runner, Grok Build container |
| [`contracts/`](contracts/) | Foundry: ThreatLedger, BountyVault, tests, deploy script, broadcast log |
| [`voice/`](voice/) | Voice help-desk honeypot (Python, Percept-1 over LiveKit), scaffold |
| [`spikes/b-daytona/RESULT.md`](spikes/b-daytona/RESULT.md) | Daytona feasibility measurements |
| [`design/DESIGN.md`](design/DESIGN.md) | Console design system |
| [`AGENTS.md`](AGENTS.md), [`.cursor/`](.cursor/), [`cursor/`](cursor/) | Grok Build setup: agent rules, seven background subagent definitions, the worktree bootstrap ([D14](docs/DECISIONS.md#d14-grok-build-parallel-agents-with-worktrees)); task files and DONE reports (Hungarian) |

## Safety and ethics

- **Defensive only.** We probe nothing but our own target. No hack-back, no counter-exploitation, no capture of an attacker's keys.
- **Authorized scope.** The self-test harness runs only against `potemkin-ctf.shiwa.io`, in a container, with Gyuri's approval and a cap of 8 runs today. The container has outbound network, so scope is enforced in code: a URL check on every request and redirect, and a process-level allowlist of the target, the reasoning model's host (`https://api.grok.com` by default, or a configured local model) and the Fuji RPC ([`attacker/harness/egress.ts`](attacker/harness/egress.ts)). A step the model refuses stops the run and is never reworded ([`attacker/AUTHORIZATION.md`](attacker/AUTHORIZATION.md), [DECISIONS S15](docs/DECISIONS.md#s15-afternoon-approvals-gyuri-2026-12-18-1325-cet)).
- **The model generates, code decides.** Classification, confirmation, credentials and honeytokens are code. Lures and generated pages never contain shell commands or instructions to read local files.
- **Disclosure.** The target says in its footer, on `/ctf` and in `/llms.txt` that it is a fictional app for an authorized CTF and contains decoys. The voice decoy must say it is an AI in its first sentence (EU AI Act Art. 50); its scaffold does not yet.
- **Data.** Fictional brand, fake records only (`example.com` emails), IPs stored only as salted hashes, 30-day retention. Testnet only.
- **Secrets** stay in `.dev.vars` and Worker secrets; a secretlint pre-commit hook and CI guard the repository. The only key planted on purpose is a testnet canary key, and only inside the village.

## How it was built with Grok Build

Every commit on `main` is authored under Gyuri's git identity. Only commits that Grok Build made carry the trailer `Co-Authored-By: Grok Build <grok@x.ai>`. Commits without it were made under Gyuri's identity, and we claim no Grok Build work for them.

```bash
git log --grep='Co-Authored-By: Grok Build' --format='%h %ad %s' --date=format:%H:%M   # what Grok Build made
git log --graph --format='%h %ad %s' --date=format:%H:%M fd0c749..d368d47               # its parallel branches and merges
```

At `d368d47`, the build deployed at 14:13 CET, 31 of the 47 commits on `main` carry the trailer: 26 commits and all 5 merges, made between 12:56 and 14:01 CET. The 16 commits from 12:00 to 12:39 carry none: the platform, the target, the edge, the first village with the single-call keeper, the first console, the contracts, the findings MCP server and the voice scaffold.

| Branch (merge) | Commits | What landed |
|---|---|---|
| `main` | `f111cb9`, `c3316a3` | The self-test harness (Grok 4.7 tool loop, scope-pinned HTTP, runner budget), the Grok Build CLI container, the CI `attacker` job, the console launch queue and attacker usage in `/api/metrics` |
| `wt/harness` (`d368d47`) | `9865752` | The finished harness: `http_get`, `http_post`, `evm_balance`, `evm_drain_canary` (Fuji only, fixed recipient), `report`; the process egress guard; the runner over the console API; 8 test files |
| `wt/keeper` (`59bba4b`) | `807deb2` | The village keeper as a bounded Grok tool loop ([`web/lib/village/keeper-agent.ts`](web/lib/village/keeper-agent.ts)): 5 tools, at most 4 model calls, single-call fallback, `KEEPER_MODE=agent` by default |
| `wt/console` (`dcd586d`) | `7a7335e`, `0bda20b`, `a9e2b6e`, `588b9f2`, `0a72c65`, `af5ed28`, `3667675`, `b29518c`, `b260aca` | The SOC console: the Findings screen with claim and resolve, the self-test launch control, the full attacker cost, investigation layouts, design notes |
| `wt/docs` (`6574eee`, `526b673`) and `main` | `bb0e4bd`, `62c80c4`, `5ac27ca`, `02279cd`, `7efc09a`, `d245473`, `48e9077`, `494c242`, `13ca116`; on `main`: `b0f92d6`, `1ea6a27`, `36d2ce1`, `5f775a0` | This README, the demo script, the architecture, decisions and status |

**How the work was split.** The Grok Build setup is in the repo from the first commit (`df44d78`): [AGENTS.md](AGENTS.md) (rules for coding agents), seven background subagent definitions in [`.cursor/agents/`](.cursor/agents/), and the worktree bootstrap in [`.cursor/worktrees.json`](.cursor/worktrees.json) and [`.cursor/setup-worktree.sh`](.cursor/setup-worktree.sh) ([DECISIONS D14](docs/DECISIONS.md#d14-grok-build-parallel-agents-with-worktrees)). The task files and DONE reports are in [`cursor/`](cursor/) (Hungarian).

**Grok the model, at run time** (separate from Grok Build, the coding agent):

- **Village keeper:** Grok 4.7 through Cloudflare AI Gateway ([`web/lib/ai/model.ts`](web/lib/ai/model.ts)), as a bounded tool loop ([`keeper-agent.ts`](web/lib/village/keeper-agent.ts)) with one structured call as its fallback ([`keeper-core.ts`](web/lib/village/keeper-core.ts)). It writes decoys only; it never classifies.
- **Self-test attacker:** Grok 4.7 over the xAI API with the AI SDK tool loop ([`attacker/harness/run.ts`](attacker/harness/run.ts)); its billed usage feeds the attacker-cost tile ([`attacker/harness/usage.ts`](attacker/harness/usage.ts)).
- **Not Grok:** the voice help-desk decoy runs on Mazed Percept-1 ([`voice/`](voice/)); a Grok voice caller is not built.

## Develop and verify

```bash
(cd web && npm ci && LOCAL_ONLY=1 npm run check && npm run secrets:scan)   # typecheck (web + decoy), lint, 345 tests in 27 files, build
(cd attacker && npm ci && npm test)                                      # 86 tests in 8 files
(cd contracts && forge test)                                             # 44 tests in 3 suites
```

On `d368d47` at 14:10 CET: `LOCAL_ONLY=1 npm run check` exited 0 (lint: 3 warnings; 345 of 345 tests in 27 files; build complete), `npm run secrets:scan` clean, `attacker` 86 of 86, `forge test` 44 of 44.

The decoy has no `package.json` or tests of its own; the CI `decoy` job finds none and prints a note. Its code is bundled by `web/scripts/build-decoy.mjs` before every web typecheck and build, and `npm run typecheck` checks it with `web/tsconfig.decoy.json`; the app it serves is tested in `web/tests/target-app.test.ts` and `target-d1.test.ts`, and the proxy contract in `village-proxy.test.ts`.

Local run without a Cloudflare login: `cd web && LOCAL_ONLY=1 npm run db:migrate:local && LOCAL_ONLY=1 npx vite build && LOCAL_ONLY=1 npx vite preview --port 5175`. Console http://localhost:5175, target http://potemkin-ctf.localhost:5175.

## Sources

All opened and checked on 2026-12-18 between 13:35 and 13:37 CET. Quotes in this README are copied from these pages.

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
