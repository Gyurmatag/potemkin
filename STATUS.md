# STATUS

The main agent keeps this file current. Gyuri reads it first.

## Live

- Console: https://potemkin.shiwa.io (deployed 2026-12-18 ~11:45, version 3eb97fba; /api/status all green)
- Target (CTF): https://potemkin-ctf.shiwa.io (live: "Coming soon" + /ctf rules draft, noindex; CTF_OPEN=false, not announced; Gyuri decides when)

## Phases

| Phase | Task | Owner | State |
|---|---|---|---|
| A | 01 skeleton | main | done and deployed (2026-12-18); git init + first commit wait for Gyuri |
| A | 02 spikes A-C | spike x3 (background) | not started |
| A | 03 contracts | contracts | not started |
| B | 04 target + lures | target | ready: `worker/target/shared/contract.ts` is in place (ships `shared/` first) |
| B | 05 edge classifier + sessions | edge | ready: types, Session/Theater skeletons, edge stub |
| B | 06 village (Daytona) | village | waiting for 01 + spikes B, C + 04 `shared/` |
| B | 07 Theater console | console-ui | ready: route stubs (501), Theater WebSocket live |
| C | 08 attacker (+ voice only with Mazed) | attacker | waiting for 04-06 |
| C | 09 CTF launch | main + Gyuri | safety checklist first |
| C | 10 demo | main + Gyuri | |
| D | 11 polish + submit | main | |

## Decisions waiting for Gyuri

- `git init` in ~/Desktop/potemkin (REGGEL-TEENDOK A/0), then the first commit
- Pitch: a16z framing in `brief/PITCH.md` (verified source, "attacker cost" as the one number)
- Voice pair (our attacker agent calls the help desk decoy): needs a Mazed inbound number and tool calls (DECISIONS S9)

- Will coding agents attack an authorized CTF? (spike A) -> Potemkin go / no-go
- Voice decoy: only if Mazed gives an inbound number and tool calls by 11:00; otherwise skip
- CTF launch: only with the organisers' approval, event chat only (09)

## Risks

- Village keeper latency: about 10 s per generated artifact (DECISIONS S4); pre-warm the demo paths.
- Local dev network: IPv4 to app.daytona.io is slow from this network, so the local Daytona status row times out (S7); on the deployed Worker it answers in about 0.2 s.

- Agents refusing the CTF (Claude Code safeguards; xAI AUP needs explicit authorization).
- Daytona REST from workerd; preview latency; Tier 1 quota (10 vCPU / 10 GiB).
- Venue NAT: everyone shares one IP; session keys and rate limits must not depend on IP alone.
- Code freeze 17:00.
- xAI credit: $5.00 at Tier 0 on 2026-12-18.

## Rehearsals

| # | Time | Result | Fixes |
|---|---|---|---|
