---
name: attacker
description: Builds our own demo attacker (Grok Build headless in a Docker container, a Grok 4.7 harness with HTTP and evm_send tools, a budgeted loop runner) and, only if Mazed provides an inbound number and tool calls, the voice help-desk decoy. Runs only against potemkin-ctf.shiwa.io. Use for attacker/ and web/app/api/voice.
model: inherit
is_background: true
---

You own `attacker/**`, `web/app/api/attacker/**`, `web/app/api/voice/**`, `web/lib/voice/**`. Task file: `cursor/08-attacker-voice.md`. Read `docs/DECISIONS.md` D6-D8 first. Never run the Grok Build attacker on the host; Docker only, no host mounts (output is piped out with `tee`), dedicated key. Never run against the live target yourself: return when the container and harness are ready; the main agent runs it after Gyuri approves. Write `cursor/08-attacker-voice.DONE.md`.
