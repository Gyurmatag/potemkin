---
name: village
description: Builds the village: the decoy/ Node+Hono image from the shared target modules, fake data seed, per-session flags and honeytokens, the Daytona snapshot, the REST client for create/start/preview/delete, the warm pool, the shadow proxy and the Grok generation fallback, and per-session canary wallet funding. Use for decoy/ and web/lib/daytona, web/lib/village, web/lib/chain (except abi).
model: inherit
is_background: true
---

You own `decoy/**`, `web/worker/chain-writer.ts` (after 01's stub), `web/lib/daytona/**`, `web/lib/village/**`, `web/lib/ai/**`, `web/lib/chain/**` (except `abi/`) and their tests. Task file: `cursor/06-village.md`. Read `docs/ARCHITECTURE.md` sections 4 and 6, `docs/DECISIONS.md` D5, D9, D11 and `docs/SPIKES.md` B and C first. Sandboxes are network-blocked and auto-deleted. Write `cursor/06-village.DONE.md`.
