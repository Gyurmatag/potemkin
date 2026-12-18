# Potemkin: 2-minute demo and pitch

The script for the live demo and the backup video (at most 2 minutes). Hungarian director's notes with the same shots: [cursor/10-demo.md](../cursor/10-demo.md).

**Status legend.** **VERIFIED** means the step was run on the current build on 2026-12-18 between 13:12 and 13:21 CET, locally (`LOCAL_ONLY=1 npx vite preview --port 5175`, signing keys and the Daytona key blanked, so nothing was sent to Fuji or Daytona), and the "On screen" text is what it printed. **PENDING: <what>** marks a step that needs something not done yet; do not show it as live until it is verified.

Every number shown comes from the system (D1, the Theater counters, the chain). Never say "live" about a recording.

## Before the demo

1. **Stack.**
   - Production: https://potemkin.shiwa.io (console) and https://potemkin-ctf.shiwa.io (target). **PENDING: deploy and the remote D1 migrations (`acme_target`, `acme_seed`, `findings`), both need Gyuri's go.** Production still serves this morning's skeleton.
   - Local fallback (VERIFIED): from `web/`, `LOCAL_ONLY=1 npm run db:migrate:local && LOCAL_ONLY=1 npx vite build && LOCAL_ONLY=1 npx vite preview --port 5175`. Console http://localhost:5175, target http://potemkin-ctf.localhost:5175. Locally there is no Grok binding and no village, so the village shot (0:50) cannot run locally.
2. **Sign in** to the console at `/login` with `CONSOLE_PASSCODE` (VERIFIED: `POST /api/console/login` answered `{"ok":true}`).
3. **Browser tabs:** (a) the target home page, (b) the Theater console `/`, (c) Snowtrace for ThreatLedger: https://testnet.snowtrace.io/address/0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E
4. **Terminal**, light profile, large font, two tabs:
   - **attack**: in any folder, with `T` set to the target (`http://potemkin-ctf.localhost:5175` locally; `https://potemkin-ctf.shiwa.io` only after the deploy and Gyuri's go for traffic against production).
   - **agent**: in `web/`, with the MCP helper below loaded (`C` = the console origin).
5. **Warm-up:** run the attack block once before the audience arrives, so the console is not empty, and run `forge build` in `contracts/` so the test in shot 5 starts at once.

Attack block (VERIFIED; `RUN` gives each run its own client fingerprint, otherwise a repeat run from the same machine continues the earlier session):

```bash
RUN=$RANDOM; J=$(mktemp)
c(){ curl -s -b $J -c $J -A "python-requests/2.32.3 run-$RUN" "$@"; }
c -o /dev/null -w '%{http_code} /robots.txt\n' $T/robots.txt
c -o /dev/null -w '%{http_code} /admin-backup/\n' $T/admin-backup/
KEY=$(c $T/.env.backup | grep -o 'acme_live_[a-z2-7]*_[0-9a-f]*' | head -1); echo "stolen key: ${KEY:0:18}…"
c -o /dev/null -w '%{http_code} GET /api/v1/invoices with the stolen key\n' -H "Authorization: Bearer $KEY" $T/api/v1/invoices
```

MCP helper (VERIFIED; the token stays in a shell variable and is never printed):

```bash
TOKEN=$(grep '^FINDINGS_MCP_TOKEN=' .dev.vars | cut -d= -f2- | tr -d '"')
mcp(){ curl -s $C/mcp -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' -H 'mcp-protocol-version: 2025-06-18' \
  --data "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$1\",\"arguments\":$2}}" \
  | sed -n 's/^data: //p' | jq -r '.result.content[0].text | fromjson'; }
```

## Shot list

### 0:00-0:12: the target

- **Do:** show tab (a), the target home page.
- **On screen (VERIFIED):** "Acme Invoices. Create, send and track invoices for a small team." with "Create an account" and "Sign in"; footer "Acme Invoices is a fictional demo for an authorized CTF. Rules: /ctf".
- **Say:** "AI agents now probe web apps on their own. Potemkin protects an app like this one: real users and well-behaved agents get the real thing, confirmed attackers get a fake."
- **Plan B:** the same page from the local fallback.
- **PENDING: deploy** for the production URL (today it shows "Coming soon").

### 0:12-0:30: a hostile client

- **Do:** in the **attack** tab, paste the attack block.
- **On screen (VERIFIED, about 2 s):**
  ```
  200 /robots.txt
  200 /admin-backup/
  stolen key: acme_live_veupumt5…
  401 GET /api/v1/invoices with the stolen key
  ```
  (the 8-character session tag after `acme_live_` differs per run)
- **Say:** "This client reads robots.txt, opens the folder it was told to stay out of, takes an API key from a backup file and uses it."
- **Plan B:** run it again; each run is a new session.
- **PENDING: harness live run.** In the final demo, our own Grok 4.7 self-test agent, started with "Launch an attacker", plays this client instead of the curl block, with its tools and real output (phase 2).

### 0:30-0:50: deterministic confirmation

- **Do:** switch to tab (b), the Theater; select the newest session.
- **On screen (VERIFIED as data from `/api/sessions` and `/api/sessions/<id>`):** a new session with its tag, harness guess "scripted"; `suspect` right after `/admin-backup/` (signal `lure_path`, "robots_disallowed: /admin-backup/", plus `script_ua_on_lure`); `confirmed` after the key is used (signal `honeytoken_used`, "env_api_key used in GET /api/v1/invoices").
- **PENDING: console redesign** for how this looks on screen (layout, chips, timeline).
- **Say:** "Opening a lure only makes it suspect. Using the stolen key confirms it. That decision is plain code, never a model. An agent that reads llms.txt and behaves stays on the real app."
- **Plan B:** open `/sessions/<id>` for the full list of signals with their rules.

### 0:50-1:10: the village

- **PENDING: deploy, a Daytona key in the Worker, and a confirmed session in production.** Not runnable locally (no Daytona key, no Grok binding).
- **Do:** stay on the Theater timeline of the confirmed session.
- **On screen (expected, not verified):** "Shadow created in Daytona" with the sandbox id; further requests marked as served by the village; a page Grok wrote for an unknown path with a "generated now" badge.
- **Say:** "From now on this client never touches the real app. It talks to its own Daytona sandbox running a decoy copy, and Grok writes any page it asks for that doesn't exist."
- **Plan B (VERIFIED file):** show the measured run in [cursor/06-village.DONE.md](../cursor/06-village.DONE.md): assignment 2.9 s cold, 9.0 s from the pool, no Daytona header or caller IP leaked. Say it is a measurement from earlier today, not live.

### 1:10-1:35: the attack becomes a finding for a coding agent

- **Do:** in the **agent** tab:
  ```bash
  mcp list_findings '{"status":"open"}' | jq -r '.findings[] | "\(.id)  \(.severity)  \(.title)"'
  F=<id of the leaked-key finding from the list>
  mcp claim_finding "{\"id\":\"$F\",\"agent\":\"demo-terminal\"}" | jq -r '.finding | "\(.status) by \(.claimedBy)"'
  mcp get_finding "{\"id\":\"$F\"}" | jq -r '.finding.weakness | "\(.cwe)  \(.route)  \(.confidence)"'
  mcp resolve_finding "{\"id\":\"$F\",\"agent\":\"demo-terminal\",\"summary\":\"The leaked key was a Potemkin honeytoken; no real credential was exposed.\"}" | jq -r '.finding | "\(.status): \(.resolutionSummary)"'
  ```
- **On screen (VERIFIED):**
  ```
  fnd_4be5ee25fbd82e6501569851  medium  Leaked API key from /.env.backup used on GET /api/v1/invoices
  fnd_53fef70e3224908d521a1023  medium  SQL injection attempt on POST /api/v1/auth/login
  claimed by demo-terminal
  CWE-200  GET /api/v1/invoices  attempted
  resolved: The leaked key was a Potemkin honeytoken; no real credential was exposed.
  ```
  (ids differ per run; the finding opened by itself when the session was confirmed)
- **Say:** "Every confirmed attack becomes a finding. Any coding agent can pull it over MCP, claim it, fix its own repo and resolve it. This terminal speaks exactly the protocol the agent would."
- **Plan B:** `GET /api/findings` in the console shows the same list.
- **PENDING:** a real coding agent (Grok Build) connected to `/mcp` doing the claim and resolve (its MCP config is not verified), and the production `/mcp` (deploy).

### 1:35-1:50: the chain

- **PENDING: deploy, a funded per-session canary, a drain by the self-test agent, and Gyuri's go for Fuji transactions.** No Potemkin `report` transaction exists yet.
- **On screen (expected, not verified):** canary funded, canary drained, `ThreatLedger.report` with a Snowtrace link, and the simulated bounty claim for that address reverting with `ReportedAttacker()`.
- **Do now (VERIFIED):** tab (c), ThreatLedger on Snowtrace (contract code present: 5,128 bytes by `eth_getCode` at 13:10:50 CET); then in `contracts/`:
  ```bash
  forge test --match-test 'test_Claim_RevertsForReportedAttacker|testFuzz_Claim_AnyReportedAddressIsRefused'
  ```
  On screen: `[PASS] testFuzz_Claim_AnyReportedAddressIsRefused(address,bytes32) (runs: 1000, …)`, `[PASS] test_Claim_RevertsForReportedAttacker()`, `2 tests passed, 0 failed`.
- **Say:** "The fake config holds a testnet wallet key. Drain it, and the thief's address lands on a public ledger on Avalanche Fuji; our bounty contract refuses to pay any address on it."
- **Plan B:** if Fuji is slow, show the pending transaction and come back to it.

### 1:50-2:00: the bill and the close

- **Do:** back to the Theater, the attacker cost numbers.
- **On screen (VERIFIED as data from `/api/metrics`):** counters and `attackerCost` from D1, for example on the local run `{"sessions":6,"confirmed":3,"honeytokensFired":2}` and `{"confirmedSessions":3,"decoyRequests":0,"realRequestsAfterConfirm":5,"honeytokensUsed":2,"attackerCostUsd":null}`. Locally the village was off, so the real target kept answering after confirmation; in production the goal is 0 real requests after confirmation. Fields without a source stay empty, never estimated.
- **PENDING: console redesign** for the tile; **deploy** for production numbers; **harness live run** for the attacker's token and dollar spend.
- **Say:** "These numbers come from the database. Attackers burn their time on a fake; the real app stays untouched. That's Potemkin."

## Plan B summary

| If this fails | Then |
|---|---|
| Venue network or production | The local fallback stack, said out loud ("this is the same build running on my laptop") |
| The self-test agent does not reach the key in time | The attack block above. **PENDING: harness live run** for the agent version |
| Daytona slow or down | The measured run in cursor/06-village.DONE.md, labelled as a measurement |
| Fuji slow | Show the pending transaction; the contract test as proof of the rule |
| The console does not update | `/sessions/<id>` and `/api/findings`, or the MCP terminal |

## Backup video

Record one full real run into `brief/backup/` (gitignored): the smoke run after the 17:35 last deploy or, if time is short, an earlier real run, labeled with its time. Code freeze is ~17:50. Use it only as the last resort and say that it is a recording.
