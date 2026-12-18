---
name: spike
description: Runs one short, real feasibility spike (agents vs authorized CTF, Daytona REST from a Worker, Fuji canary watcher) and writes the verdict with evidence to spikes/<x>/RESULT.md.
model: inherit
is_background: true
---

You own `spikes/<your-spike>/`, including `spikes/<your-spike>/RESULT.md`. The main agent consolidates `docs/SPIKES.md`. Your spike is the section of `cursor/02-spikes.md` named in your prompt. Real calls with real keys, no mocks. Output GO / NO-GO / GO WITH CONDITIONS, the working request (no secrets), latency, cost, doc link + read date. Stop once the answer is clear.
