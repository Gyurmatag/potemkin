# Potemkin contracts

Foundry project for Avalanche Fuji (chain 43113, `evm_version = "cancun"`).

- `src/ThreatLedger.sol`: the shared list of attacker wallets. The default admin registers reporters (companies) with `registerReporter(address, string)`; a reporter calls `report(attacker, evidenceHash, label)`, where `evidenceHash` is the sha256 of the evidence kept in R2. Each (attacker, evidenceHash) pair is accepted once (`DuplicateReport()`). Views: `reportCount(address)`, `isReported(address)`, `reportedBy(address, bytes32)`, `reporterName(address)`. The label is a public category (`ctf-participant`, `potemkin-demo-attacker`), never an IP hash or personal data.
- `src/BountyVault.sol`: holds the bounty EURC (6 decimals). `claim(to, claimId, amount)` (operator only) reverts `ReportedAttacker()` when `ledger.isReported(to)` and `AlreadyClaimed()` for a second payout to the same address; `fund(amount)` pulls approved EURC from anyone.
- Both use OpenZeppelin `AccessControlDefaultAdminRules` (one admin, two-step transfer with a 1-day delay).

How the two contracts meet in Potemkin (the off-chain steps are the Worker's Theater and ChainWriter Durable Objects):

```mermaid
flowchart LR
    drained["Canary wallet drained"] --> watcher["Theater DO sees the transfer"]
    watcher --> writer["ChainWriter DO signs report()"]
    writer --> ledger["ThreatLedger: address listed"]
    claim["BountyVault.claim(to)"] -.->|"reads isReported(to)"| ledger
    claim -->|"to is listed"| refused["reverts ReportedAttacker()"]
```

## Commands

```shell
forge build --sizes
forge test -vvv
forge fmt --check
node scripts/export-abis.mjs          # regenerate web/lib/chain/abi/*.ts from out/
node scripts/export-abis.mjs --check  # fail if the ABI modules are stale
```

Libraries are vendored as plain files in `lib/` (no submodules): OpenZeppelin Contracts v5.7.0 and forge-std v1.18.0. To bump them, edit the pins in `scripts/vendor-libs.sh` and rerun it.

## Deploy (Fuji)

`script/Deploy.s.sol` deploys both contracts with the OPERATOR key, registers OPERATOR as "Potemkin (demo)" and REPORTER_2 as "Partner company (demo)", approves and funds the vault with 3 EURC. The key comes from the environment at run time and is never written to a file. Broadcasting is a real on-chain action: only after approval.

```shell
# simulation against Fuji (no transactions sent)
forge script script/Deploy.s.sol --rpc-url fuji
# real deployment, after approval
forge script script/Deploy.s.sol --rpc-url fuji --broadcast
```

The signer is either `OPERATOR_PRIVATE_KEY` (0x-prefixed) exported in the shell from the gitignored wallet file, never typed inline, or a Foundry keystore account (`--account <name> --sender 0x601f4f3640381CBD05C507Fe2C3D51Eca5baEF98`), which the Foundry docs recommend. Without either the script stops with `MissingOperator()`. The Fuji broadcast log under `broadcast/Deploy.s.sol/43113/` is the deployment record; keep `broadcast/` and `cache/` until the deployment completes so `--resume` works.

Both deployed contracts are verified on Snowtrace (Routescan): [ThreatLedger](https://testnet.snowtrace.io/address/0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E/contract/43113/code) and [BountyVault](https://testnet.snowtrace.io/address/0x80e5aad2d78827da24c99a6529bdc03e30ab2141/contract/43113/code). The commands used (Snowtrace runs on Routescan):

```shell
forge verify-contract <LEDGER> src/ThreatLedger.sol:ThreatLedger --chain 43113 \
  --verifier-url https://api.routescan.io/v2/network/testnet/evm/43113/etherscan --etherscan-api-key verifyContract \
  --constructor-args $(cast abi-encode "constructor(address)" 0x601f4f3640381CBD05C507Fe2C3D51Eca5baEF98) --watch
forge verify-contract <VAULT> src/BountyVault.sol:BountyVault --chain 43113 \
  --verifier-url https://api.routescan.io/v2/network/testnet/evm/43113/etherscan --etherscan-api-key verifyContract \
  --constructor-args $(cast abi-encode "constructor(address,address,address)" <LEDGER> 0x5E44db7996c682E92a960b65AC713a54AD815c6B 0x601f4f3640381CBD05C507Fe2C3D51Eca5baEF98) --watch
```

Alternative from the Avalanche docs: Builder Hub's verifier, `--verifier custom --verifier-url https://build.avax.network/api/verify/43113/api`.
