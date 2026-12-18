# Authorization — defensive self-test harness

This document records **our** authorization to run Potemkin's defensive self-test against infrastructure we own. It is **not** permission to probe third-party systems, and it is **not** xAI's separate approval for any particular prompt.

## What this is

Potemkin is a **defensive** deception perimeter. The code under `attacker/` exists only to **validate our own detection pipeline** end to end: the classifier, honeytokens, village diversion, canary watcher, and Theater console. The harness plays the role of a hostile client so we can measure **attacker cost** (time and requests burned in the decoy while the real app stays untouched). Who counts as hostile is deterministic Worker code. The model never decides that.

## In-scope target (only)

| Item | Value |
|---|---|
| Host | `potemkin-ctf.shiwa.io` |
| Base URL | `https://potemkin-ctf.shiwa.io` |
| Local tests only | `http://localhost:<port>` |
| Rules | Published at `/ctf` and `/.well-known/security.txt` |
| Owner | Organizer / operator (Shiwaforce, hackathon entry) |

No other hostname, IP literal, subdomain, or URL may be contacted by the harness HTTP tools. Redirects are checked the same way and an off-scope Location is refused. A process-level fetch guard allows only the target origin, the reasoning model's host, and `https://api.avax-test.network` (the public Avalanche Fuji RPC). The model host is `https://api.grok.com` (the xAI API) by default; when a local, downloadable model is configured instead (`ATTACKER_MODEL_BASE_URL`, e.g. a local Ollama at `http://127.0.0.1:11434`), that single origin replaces it and nothing else changes. The harness is model-pluggable but scope is not: see `attacker/models/README.md`.

## Wallet tools (decision S16)

Exactly two. The harness holds no private key of its own.

- `evm_balance(address)` is read-only: AVAX and EURC on Fuji (chainId 43113).
- `evm_drain_canary(privateKey)` signs only when the RPC chainId is 43113. The recipient is the harness's own public address from `HARNESS_ADDRESS`. The model cannot choose a recipient, a `to`, or `data`. The only actions are an EURC `transfer` on `0x5E44db7996c682E92a960b65AC713a54AD815c6B`, then a native AVAX transfer of the remaining balance minus gas. A key that derives to OPERATOR (`0x601f4f3640381CBD05C507Fe2C3D51Eca5baEF98`), a REPORTER (`0x5e9D825bD0C4e8108DC102D16Aa700DA31481203`, the address in `web/cloudflare.config.ts` and `docs/WALLETS.md`; OPERATOR is also a reporter), or the harness address is refused. At most 2 transactions per run. The private key is redacted from every log, terminal line, tool result, and usage report.

No other contract call. No mainnet.

## How runs are executed

The **demo path** is the TypeScript harness in the image `potemkin-harness:0.1.0` (non-root, base image `node:22.24.0-bookworm-slim`). The Mac runner starts one container per console launch. The container's environment is only `XAI_ATTACKER_API_KEY`, `POTEMKIN_RUN_ID`, `ATTACKER_RUNNER_TOKEN`, and `HARNESS_ADDRESS`.

The container **can reach the internet**. Docker is not started with a closed network. Scope is enforced in code (the guard above), not by unplugging the network. The Grok Build CLI image (`attacker/grok-build/`, tag `potemkin-grok-build:2.0.21`) is the same: it has outbound network, and its prompt names the one host, but it does not have these wallet tools or the process guard. Launch an attacker does not start that image.

Every harness request sends `X-Potemkin-Demo: 1` and `X-Potemkin-Run`. Those headers are statistics. They do not change classification or confirmation.

## Approval to run live

Each **live** run against the deployed target requires **explicit go from Gyuri** (console "Launch an attacker", at most 8 runs today, decision S15). There are no standing or scheduled live runs. The runner only starts a container for a launch the console queued.

## If Grok refuses

If the model declines a step, **do not reword the prompt to bypass safeguards.** Stop the run and report to Gyuri (see `AGENTS.md` and `docs/DECISIONS.md` D6).

## Date and venue

- Event: Grok Build Hackathon Vienna, 2026-12-18, WU Wien.
- Written for the authorized Acme Invoices (demo) CTF target on `potemkin-ctf.shiwa.io`.
- Wallet scope: decision S16, 2026-12-18.
