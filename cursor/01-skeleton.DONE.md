# 01 skeleton: done and deployed (2026-12-18)

Built from the deployed Vienna base (`~/Desktop/hackathon-base/web`) and its tested libraries. Deployed with Gyuri's go on 2026-12-18, before the repository existed; it is part of the first commit `df44d78`.

## What is in place

- **Config** (`web/cloudflare.config.ts`): Worker `vienna-hackathon`, domains `potemkin.shiwa.io`, `potemkin-ctf.shiwa.io`, `vienna.shiwa.io`; Durable Objects `Session`, `Theater`, `ChainWriter` (+ the base's `Room`); `TARGET_RATE_LIMITER` (namespace 1219) and `API_RATE_LIMITER`; every planned var and secret (DECISIONS S1, S2).
- **Secrets:** `web/.dev.vars` merged from the root files by `web/scripts/merge-dev-vars.mjs` (names only, mode 600). Only `MAZED_SHARED_SECRET` is empty.
- **Host routing** (`web/worker/index.ts`): the target host goes to `web/worker/edge` (Hono stub: "Coming soon", `/ctf` rules draft, `robots.txt` Disallow, noindex, strict CSP); local dev reaches it at http://potemkin-ctf.localhost:5174 (S5).
- **Shared contracts:**
  - `web/lib/types.ts` (classification, signals, TheaterEvent, Session/Theater RPC, village and chain types, voice call events, console API types, `AttackerCost`)
  - `web/worker/target/shared/contract.ts` (AcmeDataPort, TargetContext, CreateAcmeApp; no `cloudflare:workers`)
  - `web/db/schema.ts` + migration `20261218100741_potemkin_init` (applied locally)
  - DO skeletons `web/worker/session.ts`, `web/worker/theater.ts` (WebSocket accept, publish/broadcast, snapshot, timers, /status cache), `web/worker/chain-writer.ts`, `web/worker/do-timers.ts`
  - Interface stubs: `web/lib/daytona`, `web/lib/village`, `web/lib/chain`, `web/worker/edge/honeytokens.ts`
  - Console route stubs (501 with owner): `/api/sessions`, `/api/sessions/[id]`, `/api/ledger`, `/api/metrics` (07), `/api/attacker/launch`, `/api/attacker/pending` (08); `/api/theater/ws` is live
  - `lib/obs/langfuse.ts` (D13), `lib/console-session.ts`, `lib/runner-auth.ts`, `lib/ai/model.ts` (three routes)
- **Status** (`/status`, `/api/status`): real checks, Grok and Daytona cached 60 s in the Theater (S7).
- **AI smoke test** (`POST /api/status/ai/smoke`, console only): results in DECISIONS S4.
- **CI:** jobs `web`, `decoy`, `contracts` (S8); the pre-commit hook also blocks `CTF-SOLUTION.md`.

## Checks run

- `LOCAL_ONLY=1 npm run check`: typecheck, lint (one inherited warning in `scripts/deploy.mjs`), tests, build: see the final run in the session.
- Live dev `/api/status` (2026-12-18 ~11:20): green D1, R2, Session, Theater, Langfuse API + OTLP, Fuji (chain 43113), OPERATOR 0.14 AVAX / 15 EURC, CANARY 0.03 AVAX / 5 EURC, REPORTER_2 0.01 AVAX, Grok via AI Gateway (createAI). Daytona timed out only from local workerd (IPv4 path, S7); the key answers 200 from the Mac. Mazed skipped (no docs).

## Deploy (2026-12-18, Gyuri's go)

- Remote D1 migration `20261218100741_potemkin_init` applied to `vienna-hackathon-db`.
- `npm run deploy`: Worker `vienna-hackathon`, version `3eb97fba-9b07-4fd3-a082-62b13ed50804`, custom domains potemkin.shiwa.io, potemkin-ctf.shiwa.io, vienna.shiwa.io; 15 secrets uploaded (names only in the log; `MAZED_SHARED_SECRET` empty, not declared).
- Live https://potemkin.shiwa.io/api/status: every row green: D1, R2, Session, Theater, Langfuse API + OTLP, Fuji (chain 43113), OPERATOR 0.14 AVAX / 15 EURC, CANARY 0.03 AVAX / 5 EURC, REPORTER_2 0.01 AVAX, Grok via AI Gateway (createAI, 1.4 s), Daytona (0 sandboxes, 0.2 s). Mazed skipped (no docs).
- https://potemkin-ctf.shiwa.io: "Coming soon", `/ctf` says the CTF is not open, `X-Robots-Tag: noindex, nofollow`, strict CSP.
- Console sign-in with the Potemkin `CONSOLE_PASSCODE` works; `/api/sessions` answers 501 (task 07) when signed in and 401 without; `/api/attacker/pending` answers 401 without the runner token.

## Open

- Gyuri: a screenshot of https://potemkin.shiwa.io/status here.
- Done: the repository exists (first commit `df44d78`). The leak check from cursor/01-skeleton.md (prints only one word) answered `clean` on 2026-12-18 13:16 CET over every branch: `git log -p --all | grep -qF -f <(grep -hE '^[A-Z0-9_]+=' fuji-wallets.dev.vars .dev.vars | cut -d= -f2- | grep -vE '^https?://|^(true|false)$' | awk 'length>=16') && echo LEAK || echo clean`
- `/.well-known/security.txt` and the `/ctf` contact line: task 04/09, after Gyuri picks the contact.
