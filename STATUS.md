# STATUS

The main agent keeps this file current. Gyuri reads it first. Last update: 2026-12-18 13:45 CET.

## Live

- Console: https://potemkin.shiwa.io. Deployed 2026-12-18 ~11:45, version `3eb97fba` (the skeleton). **Today's build is not deployed yet** (approved, DECISIONS S15). Checked with curl at 13:10 CET: 200, the skeleton home page ("A decoy village for AI attackers", "Live room").
- Target (CTF): https://potemkin-ctf.shiwa.io. 200, "Coming soon", `/ctf` = "CTF rules (draft)", `CTF_OPEN=false`. The organisers approved an open CTF (`docs/SPIKES.md`); Gyuri has not (S15).
- Fuji: ThreatLedger `0x9bDD…718E` (5,128 bytes of code) and BountyVault `0x80e5…2141` (4,735 bytes), `eth_getCode` at 13:10:50 CET. At 13:23:27 both reporters were registered ("Potemkin (demo)", "Partner company (demo)") and the vault held 3 EURC. No Potemkin `report` or canary transaction yet.
- GitHub: https://github.com/Gyurmatag/potemkin (public).

## Checks (2026-12-18 13:36 CET, `36d2ce1`)

| Check | Result |
|---|---|
| `cd web && LOCAL_ONLY=1 npm run check` | exit 0: typecheck clean, lint passed (1 warning, `scripts/deploy.mjs`), 287/287 tests in 22 files, build complete |
| `cd attacker && npm test` | 6/6 tests in 4 files |
| `cd contracts && forge test` | 44/44 tests in 3 suites |
| Leak check (cursor/01-skeleton.md) | `clean` at 13:16; `docs/CTF-SOLUTION.md` in no commit |
| Local end-to-end (13:12-13:21, preview on :5175, signing and Daytona keys blanked) | lure visit → `suspect`, honeytoken use or SQLi payload → `confirmed`, a finding opened by itself, MCP list/claim/get/resolve worked, `/api/metrics` answered from D1 |

## Approved for today (DECISIONS S15, S16, S18)

- Deploys and `db:migrate:remote` after a green gate and a clean secret scan; report every version id and keep the previous one.
- Up to 8 live self-test runs against our own target only, in the container; a refused step stops the run.
- Fuji testnet transactions through the ChainWriter (canary funding, `ThreatLedger.report`) and the harness's canary-only drain (S16).
- Timeline: 17:15 submission, 17:35 last deploy and one smoke run, ~17:50 last push and code freeze, 18:00 close.
- Not approved: making the CTF public, anything on mainnet, any host other than our own.

## Work in progress

| Task | Owner | State |
|---|---|---|
| 08 self-test harness: S16 wallet tools | harness agent | branch not merged yet |
| 07 console redesign | console agent | branch not merged yet |
| Village keeper as a bounded tool-loop agent behind a flag | keeper agent | in progress; docs call the keeper a generator until it lands |
| 10 demo | docs agent + Gyuri | `brief/DEMO.md`: six shots in 2:00; local steps verified, live slots pending |
| 11 polish + submit | main + Gyuri | README rewritten (sources, diagrams, sponsors, quickstart); submit at 17:15 |

## Pending slots to fill from the live run

Deploy version id; live-run timings; sandbox id; Fuji transaction hashes with Snowtrace links (funding, drain, report); finding id and PR link; console screenshots; keeper mode; sponsor audit results.

## Known issues

- Voice decoy does not yet say it is an AI in its first sentence (DECISIONS D7); must be fixed before any live call.
- `/api/metrics` `timeInVillageS` counts the time since confirmation even when no village was assigned (seen locally: 466 s with 0 sessions in the village).
- Locally the ledger read (`/api/ledger`) gives up on the Fuji RPC (local workerd network, DECISIONS S7); not seen on the deployed Worker.
- `decoy/src` is bundled but never typechecked (the web `tsconfig` only covers `web/`).

## Rehearsals

| # | Time | Result | Fixes |
|---|---|---|---|
