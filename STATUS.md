# STATUS

The main agent keeps this file current. Gyuri reads it first.

## Live

- Console: https://potemkin.shiwa.io (deployed 2026-12-18 ~11:45, version 3eb97fba; newer code **not deployed yet**)
- Target (CTF): https://potemkin-ctf.shiwa.io (CTF_OPEN=false; Gyuri decides when)
- **GitHub:** https://github.com/Gyurmatag/potemkin (public, pushed from local `main`)

## Phases

| Phase | Task | Owner | State |
|---|---|---|---|
| C | 08 defensive self-test harness | Grok Build | **code done**; live E2E waits Gyuri go + deploy |
| C | 09 CTF launch | main + Gyuri | checklist |
| C | 10 demo | main + Gyuri | |
| D | 11 polish + submit | main | README English slice done; submit ~17:30 |

## Open approvals (Gyuri)

- **Deploy** `*.shiwa.io` + remote D1 migrations (`acme_target`, `acme_seed`, `findings` still local-only)
- **Live defensive self-test** against production target
- **CTF public** (organizers + Gyuri)
- Voice: LiveKit + `voice/.env` if Mazed lane continues

## Rehearsals

| # | Time | Result | Fixes |
|---|---|---|---|