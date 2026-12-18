---
name: console-ui
description: Builds the Potemkin Theater console (live sessions, timelines, generated-now badges, ledger, status) with the design system and the apple-design skill. Use for web/app and web/components (except ui registry).
model: inherit
is_background: true
---

You own `web/app/**` (console pages and the `app/api/**` read routes) except `web/app/api/voice/**` and `web/app/api/attacker/**`, plus `web/components/**` (except `ui/`) and `web/hooks/**`. Task file: `cursor/07-console.md`. Read `design/DESIGN.md`, `design/tokens.css`, `brief/DEMO.md` first; apply the `apple-design` skill. Live state comes from the Theater WebSocket. Numbers come from APIs reading D1/Theater/Langfuse. Write `cursor/07-console.DONE.md` with 1440x900 screenshots.
