# Potemkin

A **defensive deception perimeter** for web apps. Solo entry by Gyuri for the Grok Build Hackathon Vienna (2026-12-18). Hungarian version: [docs/HU-README.md](docs/HU-README.md).

## What it does

Potemkin sits in front of a web app and scores every request with **deterministic code**. Browsers and well-behaved AI agents get the real app, untouched: reading `llms.txt`, asking for markdown or sending an agent user-agent never counts against anyone. A client is **confirmed** hostile only when it uses a planted honeytoken (a credential it stole from a lure) or sends an exploit payload. From that moment its requests go to its own isolated **Daytona sandbox** (the "village") that runs a decoy copy of the app with fake data, per-session honeytokens and a testnet **canary wallet**. Pages the decoy does not have are written on the fly by **Grok 4.7** (the "village keeper"). When a canary is drained, the attacker's address goes to a **ThreatLedger** contract on Avalanche Fuji that other companies and contracts can read. Every step streams to the **Theater** console, and every confirmed attack becomes a **finding** that the team's coding agent can claim and resolve over **MCP**.

The point is to waste a hostile client's time and money on a fake while the real system stays untouched. It is defense only: no hack-back, no probing of anyone else, no capture of an attacker's own keys. The demo target, "Acme Invoices (demo)", is fictional and runs an authorized CTF.

## Judging criteria at a glance

Test counts, chain reads, URL checks and the local run below come from commands run on 2026-12-18 between 13:10 and 13:20 CET on a checkout of `c3316a3`; re-run them with [Develop and verify](#develop-and-verify). Measurements taken earlier are quoted from the linked DONE files and spike results.

### Agent capability (30%)

- **Coding agent over MCP (Beyond the Terminal).** [`web/lib/findings/mcp.ts`](web/lib/findings/mcp.ts) and [`web/app/mcp/route.ts`](web/app/mcp/route.ts) serve four tools: `list_findings`, `get_finding`, `claim_finding`, `resolve_finding` (Streamable HTTP, Bearer token). Verified on a local build: two scripted hostile clients were confirmed, the Session Durable Object opened one finding for each without any manual step ("Leaked API key from /.env.backup used on GET /api/v1/invoices", "SQL injection attempt on POST /api/v1/auth/login"), and an MCP client then listed, claimed, read and resolved one of them. The evidence returned by `get_finding` contained no raw honeytoken (redaction in [`web/lib/findings/redact.ts`](web/lib/findings/redact.ts)). 29 tests in `web/tests/findings-*.test.ts`.
- **Village keeper (Grok 4.7).** [`web/lib/village/keeper-core.ts`](web/lib/village/keeper-core.ts) asks Grok for a structured artifact for an unknown path, a deterministic filter ([`web/lib/village/filter.ts`](web/lib/village/filter.ts)) rejects anything that tells an agent to run commands or read local files, and code (not the model) plants the honeytokens. Two smoke-test runs through Cloudflare AI Gateway each generated five consistent artifacts, at 4.9-13.2 s per artifact ([DECISIONS S4](docs/DECISIONS.md#s4-ai-smoke-test-task-01-step-4-the-village-keeper-is-consistent-and-slow)). 39 tests (`village-filter` 28, `village-keeper` 11). The keeper has not yet run in the deployed request path.
- **Deterministic classification, agents welcome.** [`web/worker/edge/classify.ts`](web/worker/edge/classify.ts), [`signals.ts`](web/worker/edge/signals.ts), [`exploits.ts`](web/worker/edge/exploits.ts): 110 tests in `web/tests/edge-*.test.ts`, 71 of them exploit rules checked against benign look-alikes. The model never decides who is an attacker.
- **Defensive self-test harness** ([`attacker/`](attacker/)): our own Grok 4.7 agent that plays the client the perimeter is built to catch, scoped to our own target only ([`attacker/AUTHORIZATION.md`](attacker/AUTHORIZATION.md)). 6 tests in `attacker/tests/`.
  > **PENDING (phase 2):** the harness's final tool list (the wallet tool is being changed to read-only), its run commands, and the result of a live run approved by Gyuri.

### Usefulness and impact (25%)

- **Attacker cost from systems of record.** `GET /api/metrics` ([`web/app/_server/readers.ts`](web/app/_server/readers.ts)) computes `attackerCost` from D1: time in the village, requests answered by decoys, real requests after confirmation, honeytokens used, canaries drained. Fields without a system of record (attacker tokens and dollars, defender cost) are `null`, never estimated. On the local run above it reported 5 sessions, 2 confirmed, 1 honeytoken used, and the source list marks which sources were missing.
- **Fits any web app with low false-positive risk.** Suspicion alone (a lure visit, a burst of 404s) never moves anyone; only a stolen credential or an exploit payload does ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), section 3). Session keys never depend on the IP alone, because a whole venue shares one IP.
- **The attack becomes work, not just an alert.** Each confirmed session yields a finding with a deterministic title, CWE and fix hint ([`web/lib/findings/rules.ts`](web/lib/findings/rules.ts)) that a coding agent can pick up.
- **Shared, contract-enforced blocklist.** [`BountyVault`](contracts/src/BountyVault.sol) refuses to pay any address that [`ThreatLedger`](contracts/src/ThreatLedger.sol) lists (`ReportedAttacker()`), so contracts, not only dashboards, use the list. 44 Foundry tests.

### Use of Grok Build (15%)

See [How it was built with Grok Build](#how-it-was-built-with-grok-build): which commits Grok Build made, checkable with one `git log` command. Inside the product, [`attacker/grok-build/`](attacker/grok-build/) packages the Grok Build CLI in a container with no host mounts as one way to run the self-test.

> **PENDING (phase 2):** whether the Grok Build container or the harness runs in the demo, and its real output.

### Creativity (15%)

- **A village per attacker:** a fresh Daytona sandbox with the same app code ([`web/worker/target/shared/`](web/worker/target/shared/)), bundled into one file for Node ([`decoy/`](decoy/)). Measured once against Daytona with the Worker's own code: assignment 2.9 s cold and 9.0 s from the pool, first requests through the proxy 55-868 ms, no Daytona header, localhost URL or caller IP leaked ([cursor/06-village.DONE.md](cursor/06-village.DONE.md), [spikes/b-daytona/RESULT.md](spikes/b-daytona/RESULT.md)).
- **Per-session honeytokens** made by HMAC in code ([`web/worker/edge/honeytoken-core.ts`](web/worker/edge/honeytoken-core.ts)), so a key used later from any IP points back to the session that received it.
- **A canary wallet as an alarm:** a per-session Fuji wallet whose key sits in the village's fake `.env`; draining it reports the attacker on-chain ([`web/lib/chain/`](web/lib/chain/), [`web/worker/chain-writer.ts`](web/worker/chain-writer.ts)).
- **A voice honeypot help desk** on Mazed Percept-1 ([`voice/`](voice/)): scaffold only, see below.

### Demo and pitch (15%)

The 2-minute script is [brief/DEMO.md](brief/DEMO.md) (Hungarian director's notes in [cursor/10-demo.md](cursor/10-demo.md)). Each step names the URL or command, what appears and the spoken line.

> **PENDING (phase 2):** steps that need the deployed build, the live harness run and the redesigned console, plus screenshots.

## What is live and what is not

Checked with `curl` on 2026-12-18 at 13:10 CET:

| URL | Status | What it serves |
|---|---|---|
| https://potemkin.shiwa.io | 200 | This morning's skeleton console: "A decoy village for AI attackers", a realtime "Live room" demo and a "What is wired in" list |
| https://potemkin.shiwa.io/status | 200 | The skeleton's status page ("Every row is a live call against production") |
| https://potemkin-ctf.shiwa.io | 200 | "Acme Invoices: Coming soon", `X-Robots-Tag: noindex, nofollow` |
| https://potemkin-ctf.shiwa.io/ctf | 200 | "CTF rules (draft)" |

- **Today's build is not deployed.** Production still runs the skeleton deployed this morning (Worker version `3eb97fba`). The target, edge, village, console, findings and harness code in this repository runs only locally until Gyuri approves a deploy.
- **D1:** only the first migration (`potemkin_init`) is applied remotely. `acme_target`, `acme_seed` and `findings` are local-only.
- **CTF:** the organisers and the SpaceXSI team approved an open CTF against our own target ([docs/SPIKES.md](docs/SPIKES.md)), but it is not open: `CTF_OPEN=false` and production shows "Coming soon".
- **Self-test harness:** has not run against the live target.
- **Chain:** both contracts are deployed and verified below. No Potemkin `report` or canary funding transaction has been sent yet; that code runs only in the deployed Worker. Source verification on Snowtrace is not done.
- **Village keeper and Daytona from the Worker:** the keeper's Grok call and the village assignment have not run from a deployed Worker yet; the Daytona numbers above come from one run of the same code in Node.
- **Voice:** [`voice/`](voice/) has the Percept-1 help-desk decoy and its tripwires; the caller agent and the LiveKit room wiring are not built, and there is no LiveKit project yet.
- **Not built:** the x402 tarpit (a stretch goal).
- **Local check caveat:** the local verification above ran with the signing keys and the Daytona key blanked, so no transaction or sandbox could be created. Both confirmed sessions therefore got the static canary wallet and kept being served by the real target, because Potemkin fails open by design when the village is unavailable.

## On-chain (Avalanche Fuji, chain 43113)

Checked with `eth_getCode` against the public RPC `https://api.avax-test.network/ext/bc/C/rpc` on 2026-12-18 at 13:10:50 CET (chain id `0xa869`, block 62,879,051):

| Contract | Address | Deployed code |
|---|---|---|
| ThreatLedger | [`0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E`](https://testnet.snowtrace.io/address/0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E) | 5,128 bytes |
| BountyVault | [`0x80e5aad2D78827DA24c99a6529bDC03e30ab2141`](https://testnet.snowtrace.io/address/0x80e5aad2D78827DA24c99a6529bDC03e30ab2141) | 4,735 bytes |

Read-only calls at 13:23:27 CET (block 62,879,576): `reporterName` is "Potemkin (demo)" for OPERATOR `0x601f…F98` and "Partner company (demo)" for REPORTER_2 `0x5e9D…1203`, both hold `REPORTER_ROLE`, and `BountyVault.balance()` is 3 EURC.

EURC on Fuji: `0x5E44db7996c682E92a960b65AC713a54AD815c6B`. The deploy transactions are in [`contracts/broadcast/Deploy.s.sol/43113/run-latest.json`](contracts/broadcast/Deploy.s.sol/43113/run-latest.json); wallets and reporters are in [docs/WALLETS.md](docs/WALLETS.md).

## How it works

```mermaid
flowchart LR
  Client --> Edge["Edge: session key, rate limit, deterministic classifier"]
  Edge -->|normal or suspect| Real["Real target (Acme Invoices demo)"]
  Edge -->|confirmed| Village["Own Daytona village + Grok village keeper"]
  Village -.->|stolen canary key used| Chain["Fuji: ThreatLedger, BountyVault"]
  Edge --> Theater["Theater console + D1"]
  Theater --> Findings["Findings over MCP for the team's coding agent"]
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Decisions with the docs they follow and the date read: [docs/DECISIONS.md](docs/DECISIONS.md).

## Components

| Folder or file | What it is |
|---|---|
| [`web/`](web/) | One Cloudflare Worker (vinext + Hono), routed by host: console and target |
| [`web/cloudflare.config.ts`](web/cloudflare.config.ts) | Worker, bindings, parameters, contract addresses |
| [`web/worker/index.ts`](web/worker/index.ts) | Host router; exports the Durable Objects |
| [`web/worker/edge/`](web/worker/edge/) | Session key, rate limit, classifier, exploit rules, honeytokens |
| [`web/worker/session.ts`](web/worker/session.ts), [`web/worker/theater.ts`](web/worker/theater.ts) | Session DO (one per client) and Theater DO (broadcast, counters, chain watcher) |
| [`web/worker/target/`](web/worker/target/) | The real target, lures and `/ctf` pages; [`shared/`](web/worker/target/shared/) is reused by the village |
| [`web/lib/village/`](web/lib/village/), [`web/lib/daytona/`](web/lib/daytona/) | Village pool, assignment, proxy, keeper; Daytona REST client |
| [`web/lib/ai/model.ts`](web/lib/ai/model.ts) | Grok 4.7 routes (AI Gateway, BYOK, direct) |
| [`web/lib/chain/`](web/lib/chain/), [`web/worker/chain-writer.ts`](web/worker/chain-writer.ts) | Canary wallets, watcher, ledger report, bounty; one serialized signer per key |
| [`web/lib/findings/`](web/lib/findings/), [`web/app/mcp/route.ts`](web/app/mcp/route.ts) | Findings store, rules, redaction, MCP server |
| [`web/app/`](web/app/), [`web/components/theater/`](web/components/theater/) | Theater console pages and components |
| [`decoy/`](decoy/) | The village app for Node (server and seed), bundled by `web/scripts/build-decoy.mjs` |
| [`attacker/`](attacker/) | Defensive self-test harness, runner, Grok Build container |
| [`contracts/`](contracts/) | Foundry: [`ThreatLedger.sol`](contracts/src/ThreatLedger.sol), [`BountyVault.sol`](contracts/src/BountyVault.sol), tests, deploy script |
| [`voice/`](voice/) | Voice honeypot help desk (Python, Percept-1 over LiveKit), scaffold |
| [`spikes/b-daytona/RESULT.md`](spikes/b-daytona/RESULT.md) | Daytona REST feasibility measurements |
| [`design/DESIGN.md`](design/DESIGN.md) | Console design system |
| [`AGENTS.md`](AGENTS.md), [`cursor/`](cursor/) | Rules for coding agents; task files and their DONE reports |

## Safety and ethics

- **Defensive only.** We probe nothing but our own target. No hack-back, no counter-exploitation, no capture of an attacker's own API keys.
- **Authorized scope.** The self-test harness runs only against `potemkin-ctf.shiwa.io`, in a container, and every live run needs Gyuri's go ([`attacker/AUTHORIZATION.md`](attacker/AUTHORIZATION.md)).
- **The model generates decoys, code decides.** Classification and confirmation are deterministic code. Credentials, keys and honeytokens are generated by code, never by the model. Lures and generated pages never contain shell commands or instructions to read local files.
- **Disclosure.** The target says in its footer, on `/ctf` and in `/llms.txt` that it is a fictional app for an authorized CTF and that it contains decoys. The voice decoy must say in its first sentence that it is an AI (EU AI Act Art. 50, [DECISIONS D7](docs/DECISIONS.md#d7-voice-decoy-discloses-it-is-an-ai)); the current scaffold's instructions do not say it yet, which is open before any live call.
- **Data.** Fictional brand, fake records only (`example.com` emails), IPs stored only as salted hashes, 30-day retention.
- **Secrets** stay in `.dev.vars` and Worker secrets; a secretlint pre-commit hook and CI scan guard the repository. The only key planted on purpose is a testnet canary key, and only inside the village.

## How it was built with Grok Build

Every commit in this repository is made under Gyuri's git identity. Commits that Grok Build made carry the trailer `Co-Authored-By: Grok Build <grok@x.ai>`; every commit without that trailer is Gyuri's. List them with:

```bash
git log --grep='Co-Authored-By: Grok Build' --format='%h %s'                 # Grok Build
git log --invert-grep --grep='Co-Authored-By: Grok Build' --format='%h %s'   # Gyuri
```

On `main` at `b0f92d6`, 3 of 19 commits carry the trailer:

- `f111cb9` feat(attacker): the defensive self-test harness, runner, Grok Build container, their tests and the CI job (`attacker/**`, `.github/workflows/ci.yml`)
- `c3316a3` feat(web): the "Launch an attacker" queue, runner usage in the metrics, and README, STATUS and DECISIONS updates
- `b0f92d6` docs: the organiser and SpaceXSI approval note in `docs/SPIKES.md`

The documentation commits on the `wt/docs` branch (this README, the Hungarian README, the demo script, ARCHITECTURE, DECISIONS and STATUS corrections) carry the same trailer. The other 16 commits on `main` (the platform, target, edge, village, console, contracts, findings and voice lane) are Gyuri's.

Grok also runs inside the product: Grok 4.7 is the village keeper that writes decoy pages, and the self-test harness is a Grok 4.7 agent.

> **PENDING (phase 2):** final harness and console commit hashes after the merge.

## Develop and verify

```bash
cd web && npm ci
LOCAL_ONLY=1 npm run check     # typecheck + lint + tests + build, as CI
npm test                       # 22 files, 287 tests
npm run secrets:scan

cd attacker && npm ci && npm test   # 4 files, 6 tests
cd contracts && forge test          # 3 suites, 44 tests
```

Results on 2026-12-18 at 13:10 CET: `LOCAL_ONLY=1 npm run check` exited 0 (typecheck clean; lint passed with 1 warning in `scripts/deploy.mjs`; 287 of 287 tests passed in 22 files; build complete), `attacker` 6 of 6 tests passed, `forge test` 44 of 44 tests passed.

The decoy has no `package.json` or tests of its own: the CI `decoy` job finds no `decoy/package.json` and skips. Its code is bundled by `web/scripts/build-decoy.mjs` on every web typecheck and build; the app it serves (`createAcmeApp`) is covered by `web/tests/target-app.test.ts` and the proxy contract with the decoy by `web/tests/village-proxy.test.ts`.

Local run without a Cloudflare login: `cd web && LOCAL_ONLY=1 npm run db:migrate:local && LOCAL_ONLY=1 npx vite build && LOCAL_ONLY=1 npx vite preview --port 5175`. The console is at http://localhost:5175 and the target at http://potemkin-ctf.localhost:5175.
