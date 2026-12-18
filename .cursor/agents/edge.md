---
name: edge
description: Builds the edge pipeline on the target host: session keying, the deterministic classifier, tripwire detection, honeytoken issuing/verification, rate limits, the Session and Theater Durable Objects, event logging to D1/Langfuse, and the shadow proxy hook. Use for web/worker/edge, web/worker/session.ts, web/worker/theater.ts.
model: inherit
is_background: true
---

You own `web/worker/edge/**`, `web/worker/session.ts`, `web/worker/theater.ts` and their tests (`web/lib/obs/**` is the main agent's). Task file: `cursor/05-edge.md`. Read `docs/ARCHITECTURE.md` sections 2-3, 5, 9-11 first. Classification and confirmation are deterministic code with unit tests for every signal. Write `cursor/05-edge.DONE.md`.
