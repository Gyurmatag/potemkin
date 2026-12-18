# Potemkin

**Defensive deception perimeter** for web apps — Grok Build Hackathon Vienna, 2026-12-18 (solo entry).

Live URLs (deploy pending Gyuri’s go; skeleton may still be on Workers):

- **Theater console:** https://potemkin.shiwa.io
- **CTF target (demo):** https://potemkin-ctf.shiwa.io

## What it does

Autonomous clients hit your real app. A **deterministic classifier** scores every request. Browsers and well-behaved agents stay on the real stack. Once a client is **confirmed** hostile (honeytoken use or exploit payload), it is quietly routed to a **per-session Daytona village**: an isolated decoy seeded with fake data, per-session honeytokens, and a Fuji testnet canary. Unknown paths are generated on the fly by **Grok** (village keeper). Drained canaries are reported to **ThreatLedger** on Avalanche Fuji. Everything streams to the **Theater** console.

This is **defense only** — no hack-back, no third-party probing.

## Architecture (request path)

```mermaid
flowchart LR
  Client --> Edge[Edge classifier]
  Edge -->|normal / suspect| Real[Real Acme CTF]
  Edge -->|confirmed| Village[Daytona village / Grok keeper]
  Village --> Chain[Fuji canary + ThreatLedger]
  Edge --> Theater[Theater + D1]
```

## Defensive self-test (`attacker/`)

The repo includes a **red-team / QA harness** that validates **our own** detection pipeline against **only** `potemkin-ctf.shiwa.io` (see `attacker/AUTHORIZATION.md`). It is not an offensive tool for other sites.

| Piece | Role |
|---|---|
| `attacker/harness/` | Grok 4.7 tool loop: `http_get`, `http_post`, `evm_send` (Fuji `chainId` 43113), `report` — no shell |
| `attacker/grok-build/` | Optional Grok Build CLI in Docker (no host mounts) |
| `attacker/runner/` | Polls `POST /api/attacker/launch` / `GET /api/attacker/pending`; reports usage to the console |

Every harness request sends `X-Potemkin-Demo: 1` for **statistics only** — classification never uses it.

**Live runs need Gyuri’s explicit approval** before hitting production.

```bash
cd attacker && npm ci
npm run wallet:new   # once → attacker/.env
npm run harness -- --target https://potemkin-ctf.shiwa.io
npm run runner       # Mac loop + console “Launch an attacker”
```

## On-chain (Fuji)

| Contract | Address |
|---|---|
| ThreatLedger | `0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E` |
| BountyVault | `0x80e5aad2D78827DA24c99a6529bDC03e30ab2141` |

EURC: `0x5E44db7996c682E92a960b65AC713a54AD815c6B` (chain 43113).

## How it was built with Grok Build

- **Gyuri** started the monorepo at 12:00, deployed Fuji contracts, and committed the edge classifier, village, Theater UI, findings MCP, and voice scaffold through the afternoon (honest timestamps on `main`).
- **Grok Build (this session)** after handover: published the public GitHub repo, implemented the **defensive self-test harness** (`attacker/`), wired **Launch an attacker** (`/api/attacker/*`) and runner-reported **attacker cost** in metrics, and wrote this README section truthfully.
- **Grok in the product:** village keeper (decoy generation), the self-test harness agent, and (when wired) the voice caller — always behind deterministic classification and scope pins.

Hungarian planning notes: `docs/HU-README.md`. Agent rules: `AGENTS.md`.

## Develop

```bash
cd web && npm ci && npm run check
cd contracts && forge test
cd attacker && npm ci && npm test
```

Secrets stay in `.dev.vars` / Worker secrets — never in git. Run `npm run secrets:scan` from `web/` before push.