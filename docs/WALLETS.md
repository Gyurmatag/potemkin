# Testnet wallets (Avalanche Fuji, chain 43113)

Generated 2026-12-18 with viem. **Testnet only, no real value.** Private keys are in the gitignored `fuji-wallets.dev.vars` at the repo root.

| Role | Address | Funding on 2026-12-18 |
|---|---|---|
| OPERATOR (ThreatLedger owner, reporter "Potemkin (demo)", canary funder, BountyVault operator) | `0x601f4f3640381CBD05C507Fe2C3D51Eca5baEF98` | 0.15 AVAX, 15 EURC (0.14 AVAX after funding REPORTER_2) |
| CANARY (static fallback bait; its key is planted in the village on purpose) | `0x90B6b175183718b0A9f99FbeaE24383C2f520Dc2` | 0.03 AVAX, 5 EURC |
| REPORTER_2 (second ThreatLedger reporter, "Partner company (demo)") | `0x5e9D825bD0C4e8108DC102D16Aa700DA31481203` | 0.01 AVAX (tx `0x4907a019…6a1d0e`) ([Snowtrace](https://testnet.snowtrace.io/address/0x5e9D825bD0C4e8108DC102D16Aa700DA31481203)) |

Per-session canary wallets are generated at runtime by the Worker and funded from OPERATOR (ARCHITECTURE section 6).

Explorer: `https://testnet.snowtrace.io/address/<address>`

## Topping up

- **AVAX:** Builder Hub faucet (Gyuri's account, 0.5 AVAX per day; cooldown until about 00:50 on 2026-12-19), or ask the Pfand OPERATOR (`0xA948dAaB80C7576E968ED50b18EB8A052509B12C`) for a transfer if Pfand is not used.
- **EURC:** https://faucet.circle.com, 20 EURC per address every 2 hours, reCAPTCHA (Gyuri by hand).
