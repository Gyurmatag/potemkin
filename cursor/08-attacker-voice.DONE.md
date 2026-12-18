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

The demo path is the harness container (`potemkin-harness:0.1.0`), started by the Mac runner after the console queues a launch. `attacker/grok-build/run.sh` is the headless CLI path; it is not what Launch an attacker starts (no wallet tools, no process egress guard).

```bash
# Image, once. Non-root, base node:22.24.0-bookworm-slim.
docker build -t potemkin-harness:0.1.0 attacker

# attacker/.env: XAI_ATTACKER_API_KEY and HARNESS_ADDRESS (public address only).
# ATTACKER_RUNNER_TOKEN is read from the environment or the root .dev.vars. Do not print it.
cd attacker && npm run runner

# Then, signed in on the console: POST /api/attacker/launch
# That click is the per-run go (S15, at most 8 live runs). The runner does not start a run on its own.

# Alternate, not the demo path. Needs POTEMKIN_RUN_APPROVED=yes and a built potemkin-grok-build:2.0.21 image.
# POTEMKIN_RUN_APPROVED=yes ./attacker/grok-build/run.sh
```

## Decisions (read 2026-12-18)

- AI SDK `generateText` + `stopWhen: [isStepCount(n), hasToolCall("report")]` — https://ai-sdk.dev/docs/agents/loop-control
- xAI billed cost: `usage.cost_in_usd_ticks` (1 USD = 10^10 ticks). When a response omits it, grok-4.7 is priced from the official rate card (input $2 / cached $0.50 / output $6 per 1M; long context at 200k is $4 / $1 / $12, and a multi-step total at or above 200k stays null) — https://docs.grok.com/developers/cost-tracking and https://docs.grok.com/developers/pricing (read 2026-12-18)
- Grok Build headless: `grok -p`, `-m`, `--output-format streaming-json`, `--always-approve`, `--no-auto-update`. Install `curl -fsSL https://x.ai/cli/unified/install.sh | bash -s <version>` (the image pins 2.0.21). API host `https://api.grok.com/v1`. — https://docs.grok.com/build/cli/headless-scripting and https://docs.grok.com/build/overview (read 2026-12-18)
- Demo path: the harness container above, not the Grok Build CLI container.
- Wallet tools: decision S16. Two tools, Fuji only, fixed recipient, key redacted. `attacker/AUTHORIZATION.md`.