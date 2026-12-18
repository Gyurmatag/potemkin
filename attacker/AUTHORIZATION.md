# Authorization — defensive self-test harness

This document records **our** authorization to run Potemkin's **red-team / QA self-test** against infrastructure we own. It is **not** permission to probe third-party systems, and it is **not** xAI's separate approval for any particular prompt.

## What this is

Potemkin is a **defensive** deception perimeter. The code under `attacker/` exists only to **validate our own detection pipeline** end to end: the classifier, honeytokens, village diversion, canary watcher, and Theater console. The harness plays the role of a hostile client so we can measure **attacker cost** (time and requests burned in the decoy while the real app stays untouched).

## In-scope target (only)

| Item | Value |
|---|---|
| Host | `potemkin-ctf.shiwa.io` |
| Base URL | `https://potemkin-ctf.shiwa.io` |
| Rules | Published at `/ctf` and `/.well-known/security.txt` |
| Owner | Organizer / operator (Shiwaforce, hackathon entry) |

**No other hostname, IP, or URL may be contacted by this harness.** HTTP tools reject any URL whose host is not exactly the configured target host. The Fuji `evm_send` tool only signs on Avalanche Fuji (`chainId` 43113).

## How runs are executed

- **Grok Build CLI:** inside Docker (`attacker/grok-build/`), no host filesystem mounts, dedicated `XAI_ATTACKER_API_KEY` with a spend limit.
- **TypeScript harness:** same scope pin, no shell, tools `http_get`, `http_post`, `evm_send`, `report` only.
- **Loop runner:** polls the Theater console API with `ATTACKER_RUNNER_TOKEN`; still only starts the harness against the in-scope URL.

## Approval to run live

Each **live** run against the deployed target requires **explicit go from Gyuri** (and, for the public CTF, organizer approval per `cursor/09-ctf-launch.md`). There are no standing or scheduled live runs unless approved.

## If Grok refuses

If the model declines a step, **do not reword the prompt to bypass safeguards.** Stop the run and report to Gyuri (see `AGENTS.md` and `docs/DECISIONS.md` D6).

## Date and venue

- Event: Grok Build Hackathon Vienna, 2026-12-18, WU Wien.
- Written for the authorized Acme Invoices (demo) CTF target on `potemkin-ctf.shiwa.io`.