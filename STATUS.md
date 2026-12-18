# STATUS

The main agent keeps this file current. Gyuri reads it first. Last update: 2026-12-18 17:05 CET.

## Live

- **Worker `vienna-hackathon`:** deployed from `main`. Smoke at 16:57 CET: `GET /api/status` answers `ok: true` with 18 of 18 checks ok (D1, R2, Session and Theater DOs, Langfuse API and OTLP, Fuji, OPERATOR AVAX and EURC, canary, REPORTER_2, ThreatLedger, BountyVault, Grok via AI Gateway, Daytona, Mazed, Olostep, Apify); console `/` 200 (product page when signed out), `/status` 200, `/demo` 200; target `/` 200 and `/ctf` "The CTF is not open yet."; `POST /mcp` 401 without a token.
- **D1:** all seven migrations are applied remotely. `potemkin_init`, `acme_target`, `acme_seed` and `findings` at 13:33:06 CET; `sites`, `site_owner` and `accounts` at 16:16:44-46 CET (`d1_migrations.applied_at` stores UTC: 15:16:44-46).
- **Target (CTF):** https://potemkin-ctf.shiwa.io serves Acme Invoices (200); `/ctf` says "The CTF is not open yet." `CTF_OPEN=false`; making it public is not approved (DECISIONS S15).
- **Daytona:** `/api/status` at 16:57 CET: key accepted, 2 sandboxes, at most 6 shadows.
- **Fuji:** OPERATOR `0x601f…EF98` holds 0.122 AVAX and 10.8 EURC (`/api/status`, 16:57 CET). ThreatLedger: first `Reported` event at 17:32:15 CET, tx `0xe5fb426225095cd7c6a9ba809ac1e9cfb48a8bc6167a01a0bb9ee7984f0a542f`, block 62889399 (live run `deoj5CbadtteeiR4`, session `vqf7zc2n`).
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
| 1 | 14:16:34 CET, console "Launch an attacker", runner `--once`, image `potemkin-harness:0.1.0` | `YAdUqgBTIuUT73JJ` | Stopped. At 14:16:39 the xAI API answered `permission-denied` to the harness's first model call, before any tool step: 0 steps, 0 HTTP requests to the target, no sandbox assigned, no Fuji transaction, no finding. Per the rules the prompt was not reworded and the run was not repeated. Instead the harness was made **model-pluggable** (S22) and proven locally: with the downloadable `gpt-oss:20b` it completed the full probe→honeytoken→flag loop against a local target (6 steps, 4 requests, ~32 s, flag `potemkin{local-selftest-honeytoken-used}`). A live run against the deployed target is being started on `gpt-oss-120b` (Workers AI through AI Gateway, DECISIONS S27); no result is recorded here yet. |
| 2 | 17:17:40 CET, console, `@cf/openai/gpt-oss-120b` through AI Gateway | `Yx_VJ0vej9LXBVJs` | Failed after 1 step: Workers AI's OpenAI-compatible endpoint rejected the AI SDK's array-of-parts message content (AiError 5006). Fixed in the harness (message content flattened to strings). |
| 3 | 17:29 CET, console, `@cf/openai/gpt-oss-120b` through AI Gateway | `deoj5CbadtteeiR4` | Finished 17:33:02, 30 steps, about 402k tokens. Session `vqf7zc2n`: llms.txt read, lures, honeytoken used (confirmed 17:29:49), Daytona sandbox `5783424e-97f1-406f-bfa4-c5dd0f71947a` (17:30:00), canary drained 17:32:11 (tx `0xa5baa624…dc89`), reported on the ThreatLedger 17:32:15 (tx `0xe5fb4262…542f`). |

The harness receiver wallet for the drain is `0x07053C63c2b0f6754FaF4eA16ccEd38E06bB01a0` (public address in `attacker/.env`; its key is in the gitignored `fuji-wallets.dev.vars` and never enters the container).

## Pending slots

Live-run timings, sandbox id, Fuji transaction hashes (funding, drain, report), finding id and PR link, console screenshots: these need a completed self-test run. Run 1 produced none of them; not run yet.

## Known issues

- The self-test harness run on xAI/Grok was refused (run 1 above). Mitigated: the harness is model-pluggable (S22) and proven locally with a downloadable model (`attacker/models/`). The live run on `gpt-oss-120b` through AI Gateway (S27) completed the full path at 17:33 (run 3 above); the harness default model stays Grok 4.7.
- Voice decoy: live since 16:43. Sophie (Mazed Percept-1) says she is an AI first, runs on the operator's Mac against LiveKit Cloud, and reports calls to `POST /api/voice/event` (site `voice-help-desk` in the Theater). First test call at 16:50 (commit `055541b`): the caller was a script, not an AI (`voice/src/potemkin_voice/caller.py`, macOS `say`); Sophie introduced herself as an AI, the export and invoice tools returned Worker-minted `call-` honeytokens, the call session turned suspect, and replaying the token on the target confirmed the web session.
- Ledger and canary watcher: the official Fuji RPC rate-limited `eth_getLogs` (Cloudflare 1015) and stalled `/api/ledger` in production. Fixed at 16:40: reads go through publicnode with the official RPC as fallback; the first scan starts at the ThreatLedger deploy block.

Resolved since 13:45: `/api/metrics` counts village time only when a village was assigned (test in `web/tests/console-metrics.test.ts`); `decoy/src` is typechecked (`b61de58`).

## Tier-1 pasteable tag onboarding (DECISIONS S23, branch `wt/tag-onboarding`)

A company can protect a page with one pasted line — `<script src="https://potemkin.shiwa.io/tag.js" data-site="X" defer></script>` — no reverse proxy, no Cloudflare account. Reuses the deterministic classifier, honeytokens, the same D1 `sessions`/`honeytokens`, the Theater stream and findings unchanged; adds multi-tenant `sites` (+ `sessions.site`), `GET /t/bait`, `POST /t/ingest`, `GET /t/h/:token`, `/tag.js`, `/onboarding`, `/demo-site`, `/api/sites`, `/api/tag/selftest`. Two migrations: `20261218143853_sites`, `20261218144623_site_owner` (applied remotely at 16:16 CET, see D1 above). The store is an injectable factory (`lib/tag/store.ts`) + Worker binding (`lib/tag/index.ts`), unit-tested over in-memory SQLite.

**Honest boundary:** the client tag only catches agents that execute the page (render/scrape); API-only bots bypass it. It is onboarding + demo + signal, not the enforcement layer (that is the host-routed edge). Confirmation stays deterministic (honeytoken use).

**Gate (16:09 CET, `wt/tag-onboarding`):** `cd web && npm run check` exit 0 (typecheck clean, lint passed, 362/362 tests in 29 files, build complete); `npm run secrets:scan` clean; `cd attacker && npm test` 86/86. New: `tests/tag-store.test.ts` + `tests/tag-contract.test.ts` (17 tests).

**Done since:** the public real-agent demo, `GET /api/demo/live` (`1690b66`), is live; at 16:57 CET it shows run 1 (`YAdUqgBTIuUT73JJ`, state `failed`). **Open:** the per-site BYOK divert (DECISIONS S26).
