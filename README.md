# Potemkin

**A deception perimeter that turns an AI agent's attack on your web app into a dead end for the attacker and a ticket for your coding agent.**

Solo entry by Gyuri for the Grok Build Hackathon Vienna, 2026-12-18. Defensive only. Hungarian summary: [docs/HU-README.md](docs/HU-README.md).

Picture an autonomous agent working through a small invoicing app at three in the morning. It reads `robots.txt`, opens the folder it was asked to stay out of, finds a backup of an `.env` file and tries the API key inside. On an ordinary app, that key is the moment the night goes wrong. Behind Potemkin, that key was minted a few seconds earlier for this one visitor, and using it is the moment the visitor stops talking to your app. From then on every request lands in a private copy of the app inside its own sandbox, filled with fake customers, a fake flag and a testnet wallet whose key is the next thing the agent will want. If it drains that wallet, its address goes onto a public ledger that other companies and contracts can read. Meanwhile your coding agent has already been handed a finding: what was probed, what was used, and which weakness class to fix.

Nobody is blocked by guesswork. Browsers and well-behaved agents (the ones that read `llms.txt`, ask for markdown or announce themselves) get the real app. A client is moved only when deterministic code sees it **use** something it stole or send an exploit payload. The model writes decoys; it never decides who is an attacker.

## Contents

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

The sequence follows the code paths. Verified on a local build on 2026-12-18: steps 1 to 10 (probe, suspicion, honeytoken, confirmation, finding opened) and 27 to 28 (claim and resolve over MCP); see [Judging criteria](#judging-criteria-at-a-glance). The village, keeper and chain steps run only on the deployed build (PENDING: live-run timings, sandbox id, Fuji transaction hashes).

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
- **The keeper is a generator today** (steps 18 and 19): one structured Grok call per unknown path, cached per session and budgeted. PENDING: keeper mode (a bounded tool-loop agent behind a flag is in progress).
- **Potemkin never fails closed.** If the village is not ready or the proxy fails, the confirmed client is served by the real app with the tarpit, and the console shows a notice.
- **Who drains the canary in our demo** (step 21) is our own self-test harness, with a tool limited to the planted testnet canary ([DECISIONS S16](docs/DECISIONS.md#s16-harness-wallet-tools-supersedes-handover-4a-read-only)). PENDING: that tool lands with the harness branch.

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
- **The defender's side is capped by configuration.** At most `GEN_BUDGET_PER_SESSION` (20) and `GEN_BUDGET_PER_HOUR` (200) generated pages; AI Gateway spend caps of $5 per hour and $25 per day; the most expensive keeper call in the gateway log so far cost $0.0122 ([DECISIONS S19](docs/DECISIONS.md#s19-ai-gateway-spend-caps)). Sandboxes stop after 15 idle minutes and delete themselves.
- **No impact on legitimate traffic by design.** Normal users and well-behaved agents get the real app with no added latency. A client is slowed only once it is suspect, and moved only once it uses a stolen credential or sends an exploit. Research shows a legitimate model-driven agent can take bait [[6]](#sources); using a leaked credential is still the line Potemkin draws.
- **An attack becomes a fix, not just an alert.** The finding carries the weakness class, the CWE, the working request and a fix hint, and the team's coding agent can claim and resolve it over MCP with a link to its pull request.
- **Shared intelligence that contracts can enforce.** The ThreatLedger is append-only and multi-reporter; BountyVault shows a contract refusing to pay a listed address.

**How it could be sold.** Our proposal, not validated with customers: per protected app per month, in the same budget line as bot management. We have no sourced market-size figure and do not quote one.

## Judging criteria at a glance

Test counts below were produced on 2026-12-18 at 13:36 CET on `36d2ce1`; the local run and the chain and URL checks between 13:10 and 13:25 CET. Re-run them with [Develop and verify](#develop-and-verify).

### Agent capability (30%)

- **Coding agent over MCP (Beyond the Terminal).** [`web/lib/findings/mcp.ts`](web/lib/findings/mcp.ts) and [`web/app/mcp/route.ts`](web/app/mcp/route.ts) expose `list_findings`, `get_finding`, `claim_finding` and `resolve_finding` (Streamable HTTP, Bearer token). On a local build, two scripted hostile clients were confirmed, the Session DO opened a finding for each before any console call, and an MCP client listed, claimed, read and resolved one; the evidence contained no raw honeytoken ([`web/lib/findings/redact.ts`](web/lib/findings/redact.ts)). 29 tests. PENDING: a real coding agent resolving a finding with a PR link (finding id and PR URL).
- **Village keeper on Grok 4.7.** [`web/lib/village/keeper-core.ts`](web/lib/village/keeper-core.ts) asks Grok for a structured artifact; [`web/lib/village/filter.ts`](web/lib/village/filter.ts) rejects anything telling an agent to run commands or read local files; code plants the honeytokens. Two smoke-test runs through AI Gateway each produced five consistent artifacts at 4.9-13.2 s per artifact ([DECISIONS S4](docs/DECISIONS.md#s4-ai-smoke-test-task-01-step-4-the-village-keeper-is-consistent-and-slow)). 39 tests. Today it is a generator; PENDING: keeper mode.
- **Deterministic classification.** [`web/worker/edge/classify.ts`](web/worker/edge/classify.ts), [`signals.ts`](web/worker/edge/signals.ts), [`exploits.ts`](web/worker/edge/exploits.ts): 110 tests, 71 of them exploit rules checked against benign look-alikes.
- **Self-test harness.** [`attacker/`](attacker/): our own Grok 4.7 agent that plays the client the perimeter is built to catch, pinned to our own target ([`attacker/AUTHORIZATION.md`](attacker/AUTHORIZATION.md)). 6 tests on `main`. Its wallet scope is decided in [DECISIONS S16](docs/DECISIONS.md#s16-harness-wallet-tools-supersedes-handover-4a-read-only). PENDING: the merged tool list and the live-run timings.

### Usefulness and impact (25%)

- Attacker cost from D1 (`GET /api/metrics`); fields without a system of record stay `null`, never estimated. Known issue: `timeInVillageS` counts time since confirmation even when no village was assigned.
- Confirmation only on use or exploit; suspicion only slows ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), section 3).
- Findings with deterministic title, CWE and fix hint ([`web/lib/findings/rules.ts`](web/lib/findings/rules.ts)).
- A contract that enforces the list: [`BountyVault`](contracts/src/BountyVault.sol) reverts `ReportedAttacker()` for any address [`ThreatLedger`](contracts/src/ThreatLedger.sol) lists; 44 Foundry tests, including a 1,000-run fuzz test of that rule.

### Use of Grok Build (15%)

See [How it was built with Grok Build](#how-it-was-built-with-grok-build): which commits Grok Build made, checkable with one `git log` command. In the product, [`attacker/grok-build/`](attacker/grok-build/) packages the Grok Build CLI in a container with no host mounts. PENDING: whether the demo run uses the Grok Build container or the TypeScript harness, with its output.

### Creativity (15%)

- A working copy of the app per attacker, not a generic maze: the same Hono module serves the real app and the village.
- Honeytokens minted per session by HMAC ([`web/worker/edge/honeytoken-core.ts`](web/worker/edge/honeytoken-core.ts)): a key used later from any IP points back to the session that received it.
- A wallet as an alarm, and an attacker registry that a contract enforces.
- A voice help-desk honeypot on Mazed Percept-1 ([`voice/`](voice/)), scaffold only.

### Demo and pitch (15%)

[brief/DEMO.md](brief/DEMO.md) is the 2-minute script (Hungarian director's notes: [cursor/10-demo.md](cursor/10-demo.md)). Each shot names the URL or command, what appears, the spoken line and a plan B, and marks what is verified and what is pending. PENDING: console screenshots and live-run timings.

## What is live and what is not

Checked with `curl` on 2026-12-18 at 13:10 CET:

| URL | Status | What it serves |
|---|---|---|
| https://potemkin.shiwa.io | 200 | This morning's skeleton console: "A decoy village for AI attackers", a realtime "Live room" demo |
| https://potemkin.shiwa.io/status | 200 | The skeleton's status page |
| https://potemkin-ctf.shiwa.io | 200 | "Acme Invoices: Coming soon", `X-Robots-Tag: noindex, nofollow` |
| https://potemkin-ctf.shiwa.io/ctf | 200 | "CTF rules (draft)" |

- **Today's build is not deployed yet.** Production runs the skeleton (Worker version `3eb97fba`). Gyuri approved deploys and remote migrations for the afternoon ([DECISIONS S15](docs/DECISIONS.md#s15-afternoon-approvals-gyuri-2026-12-18-1325-cet)). PENDING: deploy version id.
- **D1:** only `potemkin_init` is applied remotely; `acme_target`, `acme_seed` and `findings` are local until the deploy.
- **CTF:** not public. The organisers approved an open CTF ([docs/SPIKES.md](docs/SPIKES.md)); Gyuri has not ([DECISIONS S15](docs/DECISIONS.md#s15-afternoon-approvals-gyuri-2026-12-18-1325-cet)).
- **Self-test harness:** approved for at most 8 live runs today against our own target; none has run yet. PENDING: live-run timings.
- **Village and keeper from the Worker:** not run from a deployed Worker yet. The Daytona numbers come from one run of the same code in Node: assignment 2.9 s cold and 9.0 s from the pool ([cursor/06-village.DONE.md](cursor/06-village.DONE.md)). PENDING: sandbox id.
- **Chain:** contracts deployed and checked below; no Potemkin canary funding or `report` transaction yet. PENDING: Fuji transaction hashes (canary funding, drain, `ThreatLedger.report`) with Snowtrace links.
- **Voice:** the Percept-1 decoy and its tripwires exist; the caller agent, the LiveKit room and the AI disclosure in the first sentence ([DECISIONS D7](docs/DECISIONS.md#d7-voice-decoy-discloses-it-is-an-ai)) do not.
- **Not built:** the x402 tarpit, a reverse-proxy mode for an app that runs outside this Worker, a findings view in the console (findings are in the API and MCP).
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
| **SpaceXSI: Grok, Grok Build** | Grok 4.7 as the village keeper and as the self-test agent; the Grok Build CLI in a container; Grok Build as a coding agent on this repo | [`web/lib/ai/model.ts`](web/lib/ai/model.ts), [`web/lib/village/`](web/lib/village/), [`attacker/`](attacker/) | Keeper: gateway smoke tests only; harness: not yet; Grok Build commits: yes | Grok on the defender's side: writing a believable app on demand for exactly one visitor, behind deterministic rules |
| **Mazed (challenge)** | Percept-1 as a help-desk honeypot that hands out traceable voice honeytokens; `/status` checks the key | [`voice/`](voice/), [`web/lib/health.ts`](web/lib/health.ts) | No: scaffold, no caller, no LiveKit project | A live agent used as a decoy on the phone channel |
| **Beyond the Terminal (challenge; the site lists Imploa among the challenge sponsors)** | Findings shared between the console and the team's coding agent over MCP | [`web/lib/findings/`](web/lib/findings/), [`web/app/mcp/route.ts`](web/app/mcp/route.ts) | Locally verified; production after the deploy | An attack that leaves the terminal and becomes a claimed, resolved work item |
| **Crypto Club Vienna and Team1 (Onchain agents)** | ThreatLedger and BountyVault on Avalanche Fuji, per-session EURC canaries | [`contracts/`](contracts/), [`web/lib/chain/`](web/lib/chain/), [`web/worker/chain-writer.ts`](web/worker/chain-writer.ts) | Contracts and reporters: yes; canaries and reports: after the deploy | A contract that reads a shared attacker list and refuses to pay, not only a dashboard |
| **Langfuse** | OTLP traces per session, a span per request, scores for classification and time in the village | [`web/lib/obs/langfuse.ts`](web/lib/obs/langfuse.ts) | Skeleton `/status` checks only; session traces after the deploy | Agent observability applied to an attacker's session |
| **Apify** | Not used | | | |
| Red Bull, ABC Research, WU Ignite Ventures, brutkasten, lablab.ai | No product integration | | | |

Platforms Potemkin runs on that are not listed as sponsors on the event site: **Daytona** (one sandbox per confirmed attacker, [`web/lib/daytona/`](web/lib/daytona/)) and **Cloudflare** (Workers, Durable Objects, D1, R2, AI Gateway, rate limiting).

PENDING (phase 2b): the sponsor integration audit.

## Protect your own app

What an adopter configures with today's code. One limit first: the protected app must run inside this Worker as a Hono module; a reverse-proxy mode for an existing origin is not built.

1. **Hosts.** In [`web/cloudflare.config.ts`](web/cloudflare.config.ts), set `WORKER_NAME`, `CONSOLE_HOST`, `TARGET_HOST`, `DOMAINS` and the D1 id and name. [`web/worker/index.ts`](web/worker/index.ts) routes `TARGET_HOST` to the edge pipeline.
2. **Your app.** Implement `createAcmeApp(port, ctx)` in [`web/worker/target/shared/`](web/worker/target/shared/) against the contract in [`shared/contract.ts`](web/worker/target/shared/contract.ts): a Hono app with a data port and no `cloudflare:workers` import. The same module runs as the real app (D1 port, [`web/worker/target/d1-port.ts`](web/worker/target/d1-port.ts)) and as the village (Node, [`decoy/src/server.ts`](decoy/src/server.ts) with the seed in [`decoy/src/seed.ts`](decoy/src/seed.ts)).
3. **Lures.** Edit [`web/worker/target/shared/lures.ts`](web/worker/target/shared/lures.ts) (`LURE_PATHS`: the `robots.txt` entry, the HTML comment, the debug header, the `.env.backup`, the key in the JS bundle, the admin notes). Put them on the path an attacker walks. The classifier in [`web/worker/edge/`](web/worker/edge/) treats a visit as suspicion and a use as confirmation.
4. **Honeytokens.** Nothing to write: their shapes are in [`web/worker/edge/honeytoken-core.ts`](web/worker/edge/honeytoken-core.ts) and they are minted per session from `HONEYTOKEN_SECRET`.
5. **Secrets, by name, in `web/.dev.vars`** (gitignored). Required: `CONSOLE_PASSCODE`, `SESSION_SECRET`, `SESSION_SALT_SECRET`, `HONEYTOKEN_SECRET`, `REAL_FLAG`, `ATTACKER_RUNNER_TOKEN`, `OPERATOR_PRIVATE_KEY`, `CANARY_PRIVATE_KEY`, `REPORTER_2_PRIVATE_KEY`. Optional: `XAI_API_KEY`, `DAYTONA_API_KEY`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_PROJECT_ID`, `MAZED_API_KEY`, `FINDINGS_MCP_TOKEN` (and `MAZED_SHARED_SECRET`, declared but no longer used). A missing optional key shows up on `/status` as a skipped check ("DAYTONA_API_KEY not set.").
6. **Contracts (optional).** `cd contracts && forge script script/Deploy.s.sol --rpc-url fuji --broadcast`, then set `THREAT_LEDGER_ADDRESS` and `BOUNTY_VAULT_ADDRESS` in the config.
7. **Parameters.** `POOL_SIZE`, `MAX_SHADOWS`, `GEN_BUDGET_PER_SESSION`, `GEN_BUDGET_PER_HOUR`, `TARPIT_MS`, `CANARY_GAS_WEI`, `CANARY_BAIT_EURC`, `CANARY_FLOOR_EURC`, `SANDBOX_AUTOSTOP_MIN`, `DAYTONA_SNAPSHOT`.
8. **Deploy.** From `web/`: `npm ci`, `npm run db:migrate:remote`, `npm run deploy` (builds, then `cf deploy --prebuilt` with the non-empty secrets).
9. **Connect your coding agent.** Add `https://<CONSOLE_HOST>/mcp` as a remote MCP server with `Authorization: Bearer $FINDINGS_MCP_TOKEN`; ready-made Cursor and Claude Code configs are in [cursor/findings.DONE.md](cursor/findings.DONE.md).

## Sixty seconds in the console

This lists what the console shows today; its layout is being redesigned (PENDING: console screenshots).

1. **Sign in** at `/login` with the console passcode; `/` opens the Theater.
2. **Top row, attacker cost first:** time in the village, requests answered by decoys, real requests after confirmation (green at 0), honeytokens used, then sessions today, agents, moved to the village, fake flags, the real flag ("Untouched"), canaries fired and pages written by Grok. Numbers appear only once they are read; there are no placeholder zeros.
3. **Left, the live sessions:** each with its status (normal, suspect, confirmed, in the village), a heuristic guess of the client labelled as heuristic (for example "scripted" or "likely an AI agent"), its request count and "Our attacker" for self-test runs. The view follows the newest agent until you pick one.
4. **Right, the timeline of the selected session:** each request with what served it (real, village, generated), each signal and the rule behind it, the moment it became confirmed and why, "Shadow created in Daytona" with the sandbox id, generated pages marked "generated now", canary and chain events with Snowtrace links, and the `ReportedAttacker()` revert.
5. **`/sessions/<id>`:** why the session was flagged, its village, its canary wallet, its generated pages and its honeytokens.
6. **`/ledger`:** ThreatLedger reports and the registered reporters, read from Fuji. **`/status`:** a live check of every binding and integration.
7. **"Launch an attacker"** queues one self-test run for the runner. Findings are read through `GET /api/findings` and the MCP server.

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
| [`web/lib/obs/langfuse.ts`](web/lib/obs/langfuse.ts) | OTLP traces and scores |
| [`web/db/schema.ts`](web/db/schema.ts), [`web/migrations/`](web/migrations/) | D1 schema and migrations |
| [`web/app/`](web/app/), [`web/components/theater/`](web/components/theater/) | Console pages, API routes and components |
| [`decoy/`](decoy/) | The village app for Node, bundled by [`web/scripts/build-decoy.mjs`](web/scripts/build-decoy.mjs) |
| [`attacker/`](attacker/) | Self-test harness, runner, Grok Build container |
| [`contracts/`](contracts/) | Foundry: ThreatLedger, BountyVault, tests, deploy script, broadcast log |
| [`voice/`](voice/) | Voice help-desk honeypot (Python, Percept-1 over LiveKit), scaffold |
| [`spikes/b-daytona/RESULT.md`](spikes/b-daytona/RESULT.md) | Daytona feasibility measurements |
| [`design/DESIGN.md`](design/DESIGN.md) | Console design system |
| [`AGENTS.md`](AGENTS.md), [`cursor/`](cursor/) | Rules for coding agents; task files and DONE reports |

## Safety and ethics

- **Defensive only.** We probe nothing but our own target. No hack-back, no counter-exploitation, no capture of an attacker's keys.
- **Authorized scope.** The self-test harness runs only against `potemkin-ctf.shiwa.io`, in a container, with Gyuri's approval and a cap of 8 runs today; a step the model refuses stops the run and is never reworded ([`attacker/AUTHORIZATION.md`](attacker/AUTHORIZATION.md), [DECISIONS S15](docs/DECISIONS.md#s15-afternoon-approvals-gyuri-2026-12-18-1325-cet)).
- **The model generates, code decides.** Classification, confirmation, credentials and honeytokens are code. Lures and generated pages never contain shell commands or instructions to read local files.
- **Disclosure.** The target says in its footer, on `/ctf` and in `/llms.txt` that it is a fictional app for an authorized CTF and contains decoys. The voice decoy must say it is an AI in its first sentence (EU AI Act Art. 50); its scaffold does not yet.
- **Data.** Fictional brand, fake records only (`example.com` emails), IPs stored only as salted hashes, 30-day retention. Testnet only.
- **Secrets** stay in `.dev.vars` and Worker secrets; a secretlint pre-commit hook and CI guard the repository. The only key planted on purpose is a testnet canary key, and only inside the village.

## How it was built with Grok Build

Every commit is made under Gyuri's git identity. Commits that Grok Build made carry the trailer `Co-Authored-By: Grok Build <grok@x.ai>`; every commit without it is Gyuri's.

```bash
git log --grep='Co-Authored-By: Grok Build' --format='%h %s'                 # Grok Build
git log --invert-grep --grep='Co-Authored-By: Grok Build' --format='%h %s'   # Gyuri
```

On `main` at `36d2ce1`, 12 of 28 commits carry the trailer:

- `f111cb9` the self-test harness, runner, Grok Build container, tests and CI job
- `c3316a3` the "Launch an attacker" queue and runner usage in the metrics
- `b0f92d6`, `bb0e4bd`, `62c80c4`, `5ac27ca`, `02279cd`, `7efc09a`, `d245473`, `6574eee` (merge), `1ea6a27`, `36d2ce1`: documentation (this README's first version, the demo script, architecture, decisions and status corrections, approvals and timeline)

The other 16 commits (the platform, the target, the edge, the village, the console, the contracts, the findings server and the voice lane) are Gyuri's. Grok also runs inside the product: Grok 4.7 is the village keeper and the self-test agent.

PENDING: the harness, console and keeper commits after their merge.

## Develop and verify

```bash
cd web && npm ci
LOCAL_ONLY=1 npm run check     # typecheck + lint + tests + build, as CI
npm test                       # 22 files, 287 tests
npm run secrets:scan

cd attacker && npm ci && npm test   # 4 files, 6 tests
cd contracts && forge test          # 3 suites, 44 tests
```

On `36d2ce1` at 13:36 CET: `LOCAL_ONLY=1 npm run check` exited 0 (lint: 1 warning in `scripts/deploy.mjs`; 287 of 287 tests in 22 files; build complete), `attacker` 6 of 6, `forge test` 44 of 44.

The decoy has no `package.json` or tests of its own; the CI `decoy` job finds none and prints a note. Its code is bundled by `web/scripts/build-decoy.mjs` before every web typecheck and build; the app it serves is tested in `web/tests/target-app.test.ts` and `target-d1.test.ts`, and the proxy contract in `village-proxy.test.ts`.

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
