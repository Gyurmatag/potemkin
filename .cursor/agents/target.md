---
name: target
description: Builds the real CTF target "Acme Invoices (demo)" as a Hono app inside the Worker (pages, REST API, the deliberate CTF path, lures and tripwires, /ctf rules, security.txt, flag submission) and the shared page modules the village reuses. Use for web/worker/target.
model: inherit
is_background: true
---

You own `web/worker/target/**` (including `shared/`) and `docs/CTF-SOLUTION.md` (gitignored). Task file: `cursor/04-target.md`. Read `docs/ARCHITECTURE.md` sections 2-3, 10-11 and `brief/CTF-POSZTOK.md` first. Lures sit on the attacker's path. The fictional-CTF footer is on every page. Write `cursor/04-target.DONE.md`.
