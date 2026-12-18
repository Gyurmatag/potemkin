# STATUS

The main agent keeps this file current. Gyuri reads it first. Last update: 2026-12-18 13:25 CET.

## Live

- Console: https://potemkin.shiwa.io. Deployed 2026-12-18 ~11:45, version `3eb97fba` (the skeleton). **Today's build is not deployed.** Checked with curl at 13:10 CET: 200, the skeleton home page ("A decoy village for AI attackers", "Live room").
- Target (CTF): https://potemkin-ctf.shiwa.io. 200, "Coming soon", `/ctf` = "CTF rules (draft)", `CTF_OPEN=false`. The organisers and SpaceXSI approved an open CTF (`docs/SPIKES.md`); opening it is still Gyuri's call.
- Fuji: ThreatLedger `0x9bDD…718E` (5,128 bytes of code) and BountyVault `0x80e5…2141` (4,735 bytes), `eth_getCode` at 13:10:50 CET. At 13:23:27 both reporters were registered ("Potemkin (demo)", "Partner company (demo)") and the vault held 3 EURC. No Potemkin `report` or canary transaction yet.
- GitHub: https://github.com/Gyurmatag/potemkin (public).

## Checks (2026-12-18 13:10 CET, checkout of `c3316a3`)

| Check | Result |
|---|---|
| `cd web && LOCAL_ONLY=1 npm run check` | exit 0: typecheck clean, lint passed (1 warning, `scripts/deploy.mjs`), 287/287 tests in 22 files, build complete |
| `cd attacker && npm test` | 6/6 tests in 4 files |
| `cd contracts && forge test` | 44/44 tests in 3 suites |
| Leak check (cursor/01-skeleton.md) | `clean` at 13:16; `docs/CTF-SOLUTION.md` in no commit |
| Local end-to-end (preview on :5175, signing and Daytona keys blanked) | lure visit → `suspect`, honeytoken use or SQLi payload → `confirmed`, a finding opened by itself, MCP list/claim/get/resolve worked, `/api/metrics` answered from D1 |

## Work in progress

| Phase | Task | Owner | State |
|---|---|---|---|
| C | 08 defensive self-test harness | harness agent (`wt/harness`) | wallet tool changing from signing to read-only; live E2E waits for the deploy and Gyuri's go |
| C | 07 console | console agent (`wt/console`) | SOC-style redesign in progress |
| C | 09 CTF launch | main + Gyuri | approvals recorded; checklist in `cursor/09-ctf-launch.md` |
| C | 10 demo | docs agent (`wt/docs`) + Gyuri | `brief/DEMO.md` written; local steps verified, the rest marked PENDING |
| D | 11 polish + submit | main | README rewritten (`wt/docs`); submit at https://cursoraustria.com/submit by ~17:30 |

## Open approvals (Gyuri)

- **Deploy** `*.shiwa.io` and the remote D1 migrations (`acme_target`, `acme_seed`, `findings` are local-only). After the deploy every confirmed session funds a per-session canary from OPERATOR on Fuji, so the deploy is also the go for those transactions.
- **Live defensive self-test** against the production target.
- **CTF public** (organisers and SpaceXSI approved; Gyuri decides when).
- Voice: a LiveKit project and `voice/.env`, if the Mazed lane continues.
- Optional: Snowtrace source verification of the two contracts.

## Known issues

- Voice decoy does not yet say it is an AI in its first sentence (DECISIONS D7); must be fixed before any live call.
- `/api/metrics` `timeInVillageS` counts the time since confirmation even when no village was assigned (seen locally: 466 s with 0 sessions in the village).
- Locally the ledger read (`/api/ledger`) gives up on the Fuji RPC (local workerd network, DECISIONS S7); not seen on the deployed Worker.

## Rehearsals

| # | Time | Result | Fixes |
|---|---|---|---|
