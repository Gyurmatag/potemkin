# 03 - ThreatLedger és BountyVault Fujin

**Ki:** `contracts` subagent, háttérben, saját worktree, 12:00-tól. Két menetben: először build, teszt és szkriptek broadcast nélkül; a deployra a fő agent indítja újra Gyuri jóváhagyása után.
**Fájlok:** `contracts/**`, `web/lib/chain/abi/**`.

## Lépések

1. **Projekt:** `forge init contracts --no-git`, OpenZeppelin (legújabb stabil, `AccessControl`, `SafeERC20`).
2. **`foundry.toml`:** `evm_version = "cancun"`, `fuji` RPC (`https://api.avax-test.network/ext/bc/C/rpc`), `optimizer = true`.
3. **`ThreatLedger.sol`** (ARCHITECTURE 6. pont):
   - `REPORTER_ROLE`, `registerReporter(address, string name)` (admin), `ReporterRegistered` event
   - `report(address attacker, bytes32 evidenceHash, string calldata label)` (reporter): `Reported` event és `reportCount[attacker]++`
   - view-k: `reportCount`, `isReported`
   - ugyanarra a (attacker, evidenceHash) párra kétszer nem lehet reportolni (`DuplicateReport()`)
   - a `label` soha nem tartalmaz IP hash-t vagy személyes adatot (a CTF résztvevőinél: `ctf-participant`)
4. **`BountyVault.sol`:**
   - `constructor(ThreatLedger ledger, IERC20 eurc, address operator)`
   - `claim(address to, bytes32 claimId, uint256 amount)` (csak operator): `ReportedAttacker()` revert, ha `ledger.isReported(to)`; `AlreadyClaimed()` revert, ha a cím már kapott; különben `safeTransfer` és `Claimed` event
   - `fund(uint256 amount)` (bárki, `safeTransferFrom`)
5. **Tesztek:** szerepkörök, duplikáció, események, view-k; a `BountyVault` minden revert ága, különösen: egy riportolt cím `claim`-je revertel (ez a demó lánc-jelenete).
6. **Deploy és setup (soha ne broadcastolj magadtól):**
   - `script/Deploy.s.sol` az OPERATOR-ral: `ThreatLedger`, `BountyVault`.
   - reporterek: az OPERATOR "Potemkin (demo)" néven, a `REPORTER_2` (`0x5e9D825bD0C4e8108DC102D16Aa700DA31481203`) "Partner company (demo)" néven.
   - a vault feltöltése 3 EURC-vel az OPERATOR-tól.
   - Az első menetben csak lokálisan (anvil fork vagy broadcast nélkül) próbáld ki, aztán térj vissza.
7. **Verify:** `forge verify-contract <cím> src/ThreatLedger.sol:ThreatLedger --verifier-url https://api.routescan.io/v2/network/testnet/evm/43113/etherscan --etherscan-api-key verifyContract` (ugyanígy a vaultra). Ha nem megy, a forrás a repóban publikus; a demóhoz nem kritikus.
8. **Export:** a címek a `THREAT_LEDGER_ADDRESS` és `BOUNTY_VAULT_ADDRESS` varba (a fő agent fésüli), az ABI-k a `web/lib/chain/abi/*.ts`-be `as const`-szal.

## Kész, ha

- [ ] `forge test` zöld, CI zöld. (Merge gate.)
- [ ] A második menet után: deployolva és verifikálva Fujin, Snowtrace linkek, két reporter regisztrálva, a vault feltöltve.
- [ ] `cursor/03-contracts.DONE.md` címekkel, tx hash-ekkel, döntésekkel (link és dátum).
