# 07 - Theater console: DONE (console-ui agent, 2026-12-18)

## What is built

- **Reader APIs** (501 stubs replaced, `requireConsole` and the response types kept):
  - `GET /api/sessions`: the latest 100 sessions from D1 (Drizzle), newest activity first. Each row also carries `requestCount` (a correlated `COUNT(*)` on `requests_session_at_idx`), a superset of `SessionSummary`.
  - `GET /api/sessions/[id]`: `SessionDetailResponse` from D1 in one `db.batch` (session, requests, signals, honeytokens, artifacts, canary, calls). 404 for an unknown id. `canary.isStatic` compares with the address derived from `CANARY_PRIVATE_KEY` (the key never leaves the module).
  - `GET /api/metrics`: `counters` from `exports.Theater.getByName("main").counters()` (5 s timeout; on failure the same counters recomputed from D1, listed in `sources`). `attackerCost` from D1 only: a session's confirmation time is its first `honeytoken_used` / `exploit_payload` signal (the only way to confirm, D10); time in the village = last request after confirmation minus confirmation; decoy requests = `village` + `generated` at or after it; real requests = `real` strictly after the confirming request. `attackerTokens`, `attackerCostUsd`, `defenderCostUsd` and `generation.costUsd` are `null` (no system of record yet), never estimated. Window: the Theater counters' UTC day.
  - `GET /api/ledger`: viem `getLogs` of `Reported` and `ReporterRegistered` on `THREAT_LEDGER_ADDRESS` (Fuji), paged by viem's `blockRange` (2,048 blocks, halved on RPC rejection), first scan 60,000 blocks back, then incremental from the last scanned block (kept in the Theater cache via `readCache`/`writeCache`). Reporter names come from the contract's `ReporterRegistered` events. Empty address: `{ contract: null, reports: [] }`. Also returns `reporters` and each report's event `label` (superset).
- **Theater `/`** (console session required, otherwise `/login?next=/`):
  - header row: title, live connection indicator, the rule sentence ("Sessions move to the village only after using a honeytoken or sending an exploit payload."), **Launch an attacker** (POST `/api/attacker/launch`; 501 shows a calm toast; disabled with "Attack queued" / "Attack running" while the `run` state is pending/running).
  - top row: **Attacker cost today** first (time in the village, requests answered by decoys, real requests after confirmation in `ok` with a check when 0, our attacker's spend or "Unknown", defender cost or "Unknown", honeytokens used), then sessions today, agents (suspect + confirmed), moved to the village, average time in the village, fake flags submitted, real flag ("Untouched" in `ok`), canaries fired, pages written by Grok. Skeletons until the first numbers arrive (no fake zeros).
  - left: live session list (status chip normal/suspect/confirmed/in the village, harness guess with a "heuristic" pill and its reason in a tooltip, request count, last activity, "Our attacker" for demo sessions). New sessions slide in (200 ms). Help desk calls appear below when there are any.
  - right: the selected session's timeline, newest first: requests (mono path, status, real/village/generated, "generated now"), signals, tripwires with their detail, classification changes with the reason, honeytokens used, "Shadow created in Daytona" with the sandbox id, generated pages with "generated now", canary funded/drained with Snowtrace chips, chain events (shortened hash, `https://testnet.snowtrace.io/tx/<hash>`, `revert ReportedAttacker()` chip), fake/real flags, voice `call` events as a two-agent conversation.
  - it follows the newest agent (newest `firstSeen` among suspect/confirmed sessions) until the viewer picks a session; "Follow the newest agent" returns to it.
- **Live:** `hooks/use-theater.ts`: one WebSocket to `/api/theater/ws`, snapshot on connect, `ping` every 25 s (the Theater auto-answers `pong`), stale detection, exponential backoff with full jitter (0.5 s to 15 s), immediate reconnect on tab focus / `online`. A pure reducer (`components/theater/model.ts`) de-duplicates events across reconnects, keeps sessions sorted, never lets older snapshot history lower a classification, and bumps a `metricsVersion` that triggers a throttled `/api/metrics` refetch (event-driven, at most every 4 s; no polling).
- **Session page `/sessions/[id]`:** why it was flagged (each signal with its rule: confirms / suspicion / harness guess only, plus the classification changes), village (Daytona id, moved-in time, active-there duration; no remaining time), canary wallet (address, funded, drained, attacker), generated pages table, honeytokens, full timeline (live), Langfuse link (`<LANGFUSE_BASE_URL>/project/<LANGFUSE_PROJECT_ID>/sessions/<id>`, shown only when the project id is set).
- **Ledger `/ledger`:** reports table (time, attacker chip, reporter name, label, evidence hash, Snowtrace tx), reporters with their report counts, contract chip; reloads on `chain` events from the stream.
- Header navigation: Theater, Ledger, Status (kept in `components/site-header.tsx`). Login now returns to `/` by default. `/status` uses the same 1440 px frame as the other screens.

## Files (all mine)

- `web/app/page.tsx`, `web/app/sessions/[id]/page.tsx`, `web/app/ledger/page.tsx`, `web/app/status/page.tsx` (frame only)
- `web/app/api/sessions/route.ts`, `web/app/api/sessions/[id]/route.ts`, `web/app/api/metrics/route.ts`, `web/app/api/ledger/route.ts`
- `web/app/_server/readers.ts`, `web/app/_server/ledger.ts`, `web/app/_server/console-page.ts` (private folder, not routable)
- `web/components/theater/`: `model.ts`, `format.ts`, `attacker-cost.ts`, `theater-console.tsx`, `metrics-row.tsx`, `session-list.tsx`, `session-timeline.tsx`, `timeline-row.tsx`, `session-detail.tsx`, `ledger-view.tsx`, `launch-button.tsx`, `call-panel.tsx`, `status-chip.tsx`, `chain-chip.tsx`
- `web/components/site-header.tsx`, `web/components/login-form.tsx` (default `next` is `/`)
- `web/hooks/use-theater.ts`, `web/hooks/use-console-json.ts`
- `web/tests/console-format.test.ts`, `web/tests/console-metrics.test.ts`, `web/tests/console-model.test.ts`

## Checks run

- `LOCAL_ONLY=1 npx tsc --noEmit`: no errors in my files (errors remain in `worker/target/shared/app.ts`, `lib/village/index.ts`, `lib/daytona/client.ts`, `tests/edge-honeytokens.test.ts`, owned by other tasks).
- `npx oxlint app components hooks tests/console-*.ts`: 0 warnings, 0 errors.
- `npx vitest run tests/console-*.test.ts`: 3 files, 20 tests passed.
- Server-render smoke test of the components (4 tests: attacker cost first, "Unknown", "Untouched", skeletons before data, every timeline item kind, session row with heuristic and count) passed with a scratchpad Vitest config; it needs JSX compiled in Vitest, see the requests.

## Kész, ha

- [ ] `npm run check` zöld (the main agent runs it; my files pass tsc, oxlint and their tests)
- [ ] A merge után a mainen: a DEMO.md jelenetei a konzolon végigkövethetők, valódi adatokkal (needs tasks 05, 06, 08 live)
- [ ] 1440x900 screenshotok minden oldalról (the main agent runs the app; I may not start a dev server)
- [x] A design szabályok tartva: no coloured left stripes, no dark boxes, no countdown (elapsed times only), no slogans or eyebrow labels, no real brands; one colour per meaning (ok, warn, bad, decoy, chain, info); 16 px cards with the soft shadow, pill buttons and chips; 150-220 ms motion, off under `prefers-reduced-motion` (globals.css)
- [x] Accessibility: every row and chip is a real button or link with a focus ring, `aria-pressed` on the selected session, an `aria-live` announcer for the turning points (classification, village, canary, chain, flags; history excluded), external links say they open Snowtrace in a new tab

## Decisions (docs read 2026-12-18; 7 and 8 from the same pages as the existing code, not re-read)

1. Server readers in `app/_server/` (a private folder, opted out of routing). https://nextjs.org/docs/app/getting-started/project-structure#private-folders
2. D1 through Drizzle `drizzle(env.DB)` (the D1 page's pattern), `db.batch` for the session detail (one round trip; from the drizzle-orm 1.0.0-rc.6 `DrizzleD1Database` types, the D1 page does not cover it), raw `sql` for the aggregate metrics. https://orm.drizzle.team/docs/connect-cloudflare-d1
3. The Theater through Durable Object RPC (`getByName("main").counters()`, `readCache`, `writeCache`); RPC exceptions propagate to the caller, so every call is wrapped (5 s timeout on counters, cache misses tolerated). https://developers.cloudflare.com/durable-objects/best-practices/create-durable-object-stubs-and-send-requests/
4. Live feed: Hibernation WebSocket; browsers cannot send protocol ping frames, so the client sends the text `ping` that the Theater's `setWebSocketAutoResponse("ping", "pong")` answers without waking it. A code update disconnects sockets, so the client reconnects with exponential backoff and full jitter. https://developers.cloudflare.com/durable-objects/best-practices/websockets/
5. Ledger: viem `getLogs` with `events` (both contract events in one call), `strict: true` (args always decoded), `blockRange` paging (viem halves a page the RPC rejects; the Avalanche RPC page does not state a range limit, so 2,048 is a conservative page). https://viem.sh/docs/actions/public/getLogs
6. The `Reported` ABI follows `contracts/src/ThreatLedger.sol` as written today, not the draft in the task brief: `Reported(address indexed attacker, address indexed reporter, bytes32 indexed evidenceHash, string label, uint256 timestamp)`. The topic0 hash covers the types, so the draft (4 params) would never match. If the contract changes, update `REPORTED_EVENT` in `web/app/_server/ledger.ts`.
7. Data fetching in effects with abort and stale-answer guards; refetch on events, never on a timer. https://react.dev/learn/synchronizing-with-effects#fetching-data
8. Numbers through `Intl.NumberFormat` / `Intl.RelativeTimeFormat` / `Intl.DateTimeFormat` (en-US, Europe/Vienna). https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat
9. Langfuse session link: sessions are grouped by `sessionId`; the UI path `/project/<id>/sessions/<sessionId>` is inferred from the docs' example link, not documented as a rule. https://langfuse.com/docs/observability/features/sessions

## Requested shared-contract changes (main agent)

1. `lib/types.ts` `SessionSummary`: add `requestCount: number` (the API already sends it; the Theater's `session` events and snapshot should carry it too).
2. `lib/types.ts` `LedgerResponse`: add `label: string` to each report (the event's public category) and `reporters: { address: string; label: string }[]` (the API already sends both).
3. `lib/types.ts` `MetricsResponse.generation.inputTokens`: make it `number | null`, or add `input_tokens` to `artifacts`. D1 stores output tokens only, so the API sends `0` today and lists "Generation input tokens" as a missing source; the UI does not show it.
4. `lib/types.ts` `TheaterEvent` `chain`: add `sessionId: string | null`. Today a chain event is matched to a session when its `detail` names the session's canary, the attacker address from its canary event, or its tag.
5. Attacker spend: `RunStateUpdate.usage` has no store. Persist it (for example a `runs` table, or the Theater `launches` row) and I fill `attackerTokens` / `attackerCostUsd` from it; until then the tile says "Unknown".
6. Task 05: `Theater.snapshot()` should include the active sessions; the console also reads `/api/sessions` once on connect, so it works either way. Set `langfuse.session.id` to the Potemkin session id on the traces so the session page's Langfuse link lands.
7. `vitest.config.ts`: add `oxc: { jsx: { runtime: "automatic" } }` (tsconfig has `jsx: preserve`, so Vitest cannot import `.tsx`). Then the render smoke test at `/private/tmp/claude-502/s/655100465005/scratchpad/console-render.test.ts` can move to `web/tests/console-render.test.ts`.
8. `lib/site.ts` `navigation` (Home, Status) is no longer used by the header; remove it or change it to Theater, Ledger, Status.

## Click-through for the main agent

1. Open `/` signed out: it redirects to `/login?next=/`; sign in: back on the Theater.
2. Theater with an empty D1: skeletons, then zeros from the Theater counters, "Real flag: Untouched" in green, "No sessions yet" with its explanation, the indicator says "Live".
3. Press "Launch an attacker": today a calm toast ("not available yet"), no error.
4. With traffic from task 05: sessions slide in; the newest suspect/confirmed one is selected; requests, tripwires, "Shadow created in Daytona" and "generated now" appear on the right without a reload; the top numbers update within about 4 s.
5. Click another session: "Follow the newest agent" appears; "Open session" goes to `/sessions/<id>`.
6. `/ledger`: with `THREAT_LEDGER_ADDRESS` empty, "not configured yet"; after deployment, reports with Snowtrace links and the two reporters.
7. 1440x900 screenshots of `/`, `/sessions/<id>`, `/ledger`, `/status` for this file.

## Open items

- Screenshots and the visual pass at 1440x900 (main agent).
- The first ledger scan reads up to about 30 pages from the Fuji RPC (sequential); later loads read only new blocks.
- The old base components `components/live-presence.tsx` and `hooks/use-room.ts` are no longer used by any page; left in place.
