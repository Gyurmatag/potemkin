# 08 - Defensive self-test harness + runner (DONE report)

Agent: Grok Build, 2026-12-18. Files: `attacker/**`, `web/app/api/attacker/**`, `web/lib/attacker/**`, `web/worker/theater.ts` (usage cache), `web/app/_server/readers.ts` (metrics).

## Kész, ha

- [x] `npm test` zöld az `attacker/`-ben (scope pin, Fuji chain id, runner budget, usage ticks).
- [ ] Fő agent + Gyuri jóváhagyása után mainen: élő futás confirmed → falu → hamis flag → canary (Theater). **Nem futtattuk élőben** — Gyuri go kell.
- [x] Harness + runner parancsok dokumentálva (README, `attacker/AUTHORIZATION.md`).
- [x] **Launch an attacker** → `POST /api/attacker/launch`; runner → `GET/POST /api/attacker/pending` + `ATTACKER_RUNNER_TOKEN`.
- [x] Runner `done` + `usage` → Theater cache → `/api/metrics` attacker cost tile (tokens + USD ticks ha elérhető).
- [ ] Hangcsali (Mazed) — kimaradt, nincs inbound szám.
- [x] Ez a DONE fájl.

## Futtatás (defensive self-test only)

```bash
# Harness (egy futás)
cd attacker && npm ci
cp .env.example .env   # + wallet:new + kulcsok
npm run harness -- --target https://potemkin-ctf.shiwa.io

# Grok Build CLI (Docker, nincs host mount)
export XAI_ATTACKER_API_KEY=…
./attacker/grok-build/run.sh

# Loop runner (Mac, konzol pending + óránkénti büdzsé)
npm run runner
```

## Decisions (read 2026-12-18)

- AI SDK `generateText` + `stopWhen: [isStepCount(n), hasToolCall("report")]` — https://ai-sdk.dev/docs/agents/loop-control
- xAI billed cost: `providerMetadata.xai.costInUsdTicks` — https://docs.grok.com/developers/cost-tracking
- Grok Build headless Docker — https://docs.grok.com/build/cli/headless-scripting