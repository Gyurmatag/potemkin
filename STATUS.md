# STATUS

The main agent keeps this file current. Gyuri reads it first. Last update: 2026-12-18 15:14 CET.

## Live

- **Worker `vienna-hackathon`:** version `9ec68019-c3da-43d8-8c79-2e6dda29cc0b`, deployed 2026-12-18 15:14 CET from `4320537` (`npm run deploy`, cf CLI) — adds the pluggable-local-model note to the Theater self-test panel (S22). Rollback target: `dadcb9f8-d249-4e53-b79b-af1fcd18fe80` (14:13:35 CET). Smoke after deploy: `/api/status` 200 with all 16 checks ok; target `/` 200 and `/ctf` "not open"; console `/` 307 to `/login`; `/mcp` 401 without a token.
- **D1:** all four migrations (`potemkin_init`, `acme_target`, `acme_seed`, `findings`) are applied remotely (recorded at 13:33:06 CET); `npm run db:migrate:remote` at 14:12 found nothing left to apply.
- **Console:** https://potemkin.shiwa.io. Smoke at 14:14-14:16 CET: anonymous `/` answers 307 to `/login`; sign-in with `CONSOLE_PASSCODE` answers 200 and `/` renders the Theater; `GET /api/status` answers 200 with all 16 checks ok (D1, R2, Session and Theater DOs, Langfuse API and OTLP, Fuji, OPERATOR AVAX and EURC, canary, REPORTER_2, ThreatLedger, BountyVault, AI Gateway with grok-4.7, Daytona, Mazed) and every secret set; `/status` 200 on the console and `vienna.shiwa.io`.
- **MCP:** `POST /mcp` answers 401 without a token and with a wrong one.
- **Target (CTF):** https://potemkin-ctf.shiwa.io serves Acme Invoices (200); `/ctf` says "The CTF is not open yet." `CTF_OPEN=false`; making it public is not approved (DECISIONS S15).
- **Daytona:** 3 pool sandboxes, all `pool=free`, `started`, `networkBlockAll`, on the current decoy bundle `41a48e15a7b1`; no assigned or leftover shadows.
- **Fuji:** OPERATOR `0x601f…EF98` holds 0.128 AVAX and 11.2 EURC (`/api/status`, 14:14 CET), enough for 10 canaries at 0.003 AVAX plus 0.2 EURC each. No transaction was sent during the smoke.
- **Keeper:** `KEEPER_MODE` is `agent` on the deployed build (a bounded Grok tool loop, `807deb2`); the single-call generator stays as the fallback.
- **GitHub:** https://github.com/Gyurmatag/potemkin (public).

## Checks (2026-12-18 14:10 CET, `d368d47`)

| Check | Result |
|---|---|
| `cd web && LOCAL_ONLY=1 npm run check` | exit 0: typecheck clean, lint passed (3 warnings), 345/345 tests in 27 files, build complete |
| `cd web && npm run secrets:scan` | exit 0, clean |
| `cd attacker && npm test` | 86/86 tests in 8 files |
| `cd contracts && forge test` | 44/44 tests in 3 suites |

Since then, `b61de58` adds `decoy/src` to `npm run typecheck` (clean). The self-test harness is now **model-pluggable** (DECISIONS S22): `cd attacker && npm run typecheck` and `npm test` (86/86) stay green after the change.

## Self-test runs (at most 8 today, DECISIONS S15)

| # | Launched | Launch id | Result |
|---|---|---|---|
| 1 | 14:16:34 CET, console "Launch an attacker", runner `--once`, image `potemkin-harness:0.1.0` | `YAdUqgBTIuUT73JJ` | Stopped. At 14:16:39 the xAI API answered `permission-denied` to the harness's first model call, before any tool step: 0 steps, 0 HTTP requests to the target, no sandbox assigned, no Fuji transaction, no finding. Per the rules the prompt was not reworded and the run was not repeated. Instead the harness was made **model-pluggable** (S22) and proven locally: with the downloadable `gpt-oss:20b` it completed the full probe→honeytoken→flag loop against a local target (6 steps, 4 requests, ~32 s, flag `potemkin{local-selftest-honeytoken-used}`). A live run against the deployed target still waits for Gyuri. |

The harness receiver wallet for the drain is `0x07053C63c2b0f6754FaF4eA16ccEd38E06bB01a0` (public address in `attacker/.env`; its key is in the gitignored `fuji-wallets.dev.vars` and never enters the container).

## Pending slots

Live-run timings, sandbox id, Fuji transaction hashes (funding, drain, report), finding id and PR link, console screenshots: these need a completed live run. Run 1 produced none of them, so they stay pending.

## Known issues

- The self-test harness run on xAI/Grok was refused (run 1 above). Mitigated: the harness is model-pluggable (S22) and proven locally with a downloadable model (`attacker/models/`). A live run against the deployed target still needs Gyuri's go; the default model stays Grok 4.7.
- Voice decoy: live since 16:43. Sophie (Mazed Percept-1) says she is an AI first, runs on the operator's Mac against LiveKit Cloud, and reports calls to `POST /api/voice/event`; the first real call reached the production Theater (site `voice-help-desk`).
- Ledger and canary watcher: the official Fuji RPC rate-limited `eth_getLogs` (Cloudflare 1015) and stalled `/api/ledger` in production. Fixed at 16:40: reads go through publicnode with the official RPC as fallback; the first scan starts at the ThreatLedger deploy block.

Resolved since 13:45: `/api/metrics` counts village time only when a village was assigned (test in `web/tests/console-metrics.test.ts`); `decoy/src` is typechecked (`b61de58`).

## Tier-1 pasteable tag onboarding (DECISIONS S23, branch `wt/tag-onboarding`)

A company can protect a page with one pasted line — `<script src="https://potemkin.shiwa.io/tag.js" data-site="X" defer></script>` — no reverse proxy, no Cloudflare account. Reuses the deterministic classifier, honeytokens, the same D1 `sessions`/`honeytokens`, the Theater stream and findings unchanged; adds multi-tenant `sites` (+ `sessions.site`), `GET /t/bait`, `POST /t/ingest`, `GET /t/h/:token`, `/tag.js`, `/onboarding`, `/demo-site`, `/api/sites`, `/api/tag/selftest`. Two migrations: `20261218143853_sites`, `20261218144623_site_owner` (both applied local; **remote migration still owed before deploy**, needs Gyuri). The store is an injectable factory (`lib/tag/store.ts`) + Worker binding (`lib/tag/index.ts`), unit-tested over in-memory SQLite.

**Honest boundary:** the client tag only catches agents that execute the page (render/scrape); API-only bots bypass it. It is onboarding + demo + signal, not the enforcement layer (that is the host-routed edge). Confirmation stays deterministic (honeytoken use).

**Gate (16:09 CET, `wt/tag-onboarding`):** `cd web && npm run check` exit 0 (typecheck clean, lint passed, 362/362 tests in 29 files, build complete); `npm run secrets:scan` clean; `cd attacker && npm test` 86/86. New: `tests/tag-store.test.ts` + `tests/tag-contract.test.ts` (17 tests).

**Open (follow-ups):** a public real-agent demo (`GET /api/demo/live`, reads the latest real attacker run — Gyuri 16:18, no mocks) and the per-site BYOK divert (DECISIONS S26). A real end-to-end live run still needs Gyuri's go + a working model (the 14:16 xAI run was refused).
