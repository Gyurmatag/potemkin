# Testnet wallets (Avalanche Fuji, chain 43113)

Generated 2026-12-18 with viem. **Testnet only, no real value.** Private keys are in the gitignored `fuji-wallets.dev.vars` at the repo root.

| Role | Address | Funding on 2026-12-18 |
|---|---|---|
| OPERATOR (ThreatLedger owner, reporter "Potemkin (demo)", canary funder, BountyVault operator) | `0x601f4f3640381CBD05C507Fe2C3D51Eca5baEF98` | 0.15 AVAX, 15 EURC (0.14 AVAX after funding REPORTER_2) |
| CANARY (static fallback bait; its key is planted in the village on purpose) | `0x90B6b175183718b0A9f99FbeaE24383C2f520Dc2` | 0.03 AVAX, 5 EURC |
| HARNESS (drain receiver of our self-test harness; DECISIONS S20; key never enters the container) | `0x07053C63c2b0f6754FaF4eA16ccEd38E06bB01a0` | none (receives only drained canary funds) |
| REPORTER_2 (second ThreatLedger reporter, "Partner company (demo)") | `0x5e9D825bD0C4e8108DC102D16Aa700DA31481203` | 0.01 AVAX (tx `0x4907a019…6a1d0e`) ([Snowtrace](https://testnet.snowtrace.io/address/0x5e9D825bD0C4e8108DC102D16Aa700DA31481203)) |

Per-session canary wallets are generated at runtime by the Worker and funded from OPERATOR (ARCHITECTURE section 6).

Explorer: `https://testnet.snowtrace.io/address/<address>`

## Topping up

- **AVAX:** Builder Hub faucet (Gyuri's account, 0.5 AVAX per day; cooldown until about 00:50 on 2026-12-19).
- **EURC:** https://faucet.circle.com, 20 EURC per address every 2 hours, reCAPTCHA (Gyuri by hand).

## Contracts (Avalanche Fuji, deployed 2026-12-18)

| Contract | Address | State read from the chain after deploy |
|---|---|---|
| ThreatLedger | `0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E` ([Snowtrace](https://testnet.snowtrace.io/address/0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E)) | 5,128 B code; reporters OPERATOR "Potemkin (demo)" and REPORTER_2 "Partner company (demo)" |
| BountyVault | `0x80e5aad2D78827DA24c99a6529bDC03e30ab2141` ([Snowtrace](https://testnet.snowtrace.io/address/0x80e5aad2D78827DA24c99a6529bDC03e30ab2141)) | 4,735 B code; reads the ledger above; 3 EURC for bounties |

- Six transactions, all status 1, blocks 62876232-62876247, signed by OPERATOR. The record with every hash is `contracts/broadcast/Deploy.s.sol/43113/run-latest.json`.
- OPERATOR after the deploy: 12 EURC (3 EURC moved into the vault).
- `/status` reads both contracts live: code present, both reporters registered, the vault's ledger and its EURC balance.
