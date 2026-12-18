# 03 contracts: first pass done (2026-12-18)

First pass only: contracts, tests, deploy script and ABI export. Nothing was broadcast. The second pass (Fuji deploy and verify) needs Gyuri's approval and is run by the main agent.

## Kész, ha

- [x] `forge test` green locally: `Ran 3 test suites ...: 44 tests passed, 0 failed, 0 skipped (44 total tests)`. CI not run yet (no commit from this task).
- [ ] After the second pass: deployed and verified on Fuji, Snowtrace links, two reporters registered, vault funded. **Pending approval.**
- [x] This file with decisions (link and date). Addresses and tx hashes: added after the second pass.

## Files

- `contracts/foundry.toml`: solc 0.8.39, `evm_version = "cancun"`, optimizer on (200 runs), explicit remappings, `fuji` RPC alias, fuzz runs 1000.
- `contracts/src/ThreatLedger.sol`, `contracts/src/BountyVault.sol`
- `contracts/test/ThreatLedger.t.sol` (21), `contracts/test/BountyVault.t.sol` (21), `contracts/test/Deploy.t.sol` (2), `contracts/test/mocks/MockEURC.sol` (test-only tokens)
- `contracts/script/Deploy.s.sol`
- `contracts/scripts/vendor-libs.sh` (re-vendors the pinned libraries as plain files), `contracts/scripts/export-abis.mjs` (writes the ABI modules; `--check` fails when they are stale)
- `contracts/lib/openzeppelin-contracts` (v5.7.0) and `contracts/lib/forge-std` (v1.18.0), vendored as plain files. All 368 OpenZeppelin `.sol` files under `contracts/` are present, and the files we use match the upstream tag's git blob hashes.
- `contracts/README.md`, `contracts/.gitignore`
- `web/lib/chain/abi/threat-ledger.ts` (`threatLedgerAbi`), `web/lib/chain/abi/bounty-vault.ts` (`bountyVaultAbi`), both `as const`, generated from `contracts/out/`.

## Contracts

- **ThreatLedger:** `REPORTER_ROLE`; `registerReporter(address, string)` (default admin only; calling it again renames) emits `ReporterRegistered`; `report(attacker, evidenceHash, label)` (reporter only) emits `Reported(attacker, reporter, evidenceHash, label, timestamp)` and increments `reportCount`; `DuplicateReport()` for the same (attacker, evidenceHash) pair, whoever reports it; `ZeroAddress()`, `EmptyEvidence()`, `EmptyName()`. Views: `reportCount`, `isReported`, `reportedBy(attacker, evidenceHash)`, `reporterName`.
- **BountyVault:** `constructor(ThreatLedger, IERC20 eurc, address operator)`; the operator gets `OPERATOR_ROLE` and is the default admin. `claim(to, claimId, amount)` (operator only) checks in this order: `ZeroAddress`, `ZeroAmount`, **`ReportedAttacker`**, `AlreadyClaimed`; then `hasClaimed[to] = true`, `Claimed` event and `safeTransfer`. A reported address gets `ReportedAttacker` even if it claimed before. `fund(amount)` (anyone, `safeTransferFrom`, `Funded` event). View `balance()`.
- **Deploy.s.sol:** deploys both with the OPERATOR as admin, registers OPERATOR as "Potemkin (demo)" and REPORTER_2 `0x5e9D825bD0C4e8108DC102D16Aa700DA31481203` as "Partner company (demo)", approves and funds the vault with 3 EURC (`3_000_000`). The signer is `OPERATOR_PRIVATE_KEY` from the environment or a keystore `--account`; otherwise it stops with `MissingOperator()`.

## Checks run

- `forge build --sizes`: ThreatLedger 5,128 B runtime / 5,610 B initcode; BountyVault 4,735 B / 5,440 B (well under the 24,576 B limit).
- `forge test -vvv`: 44 passed (fuzz 1000 runs). The revert tests cover roles, duplicates, events, views, the two-step admin transfer, and every BountyVault branch: non-operator, zero recipient, zero amount, reported attacker (also after an earlier claim, and as a fuzz over any reported address), already claimed, vault too short, a token that returns false (SafeERC20), fund without approval, zero-address constructor arguments.
- `forge fmt --check`: clean.
- Gas (`forge test --gas-report`, median): `report` ~73k, `registerReporter` ~75k, `claim` ~88k for a first payout, `isReported` 2.6k.
- **Dry run of `script/Deploy.s.sol`** against a local `anvil --fork-url https://api.avax-test.network/ext/bc/C/rpc` (chain id 43113, the real Fuji EURC contract), signed with anvil's default test account 0, which got 15 test EURC through `anvil_setStorageAt` on the local fork only (FiatToken balance slot 9; `anvil_dealERC20` cannot find the packed slot). Simulation only, no `--broadcast`: both contracts deployed, both reporters registered, vault balance 3,000,000. Estimated total gas for the 6 transactions: 3,547,217. The dry-run files were deleted afterwards.
- `cd web && LOCAL_ONLY=1 npx tsc --noEmit`: exit 0 with the ABI modules in place.

## Second pass (main agent, after approval)

```shell
cd contracts
# load the key without printing it (variable name as in web/lib/env.ts; the value must be 0x-prefixed)
export OPERATOR_PRIVATE_KEY="$(grep -E '^OPERATOR_PRIVATE_KEY=' ../.dev.vars | cut -d= -f2- | tr -d '"')"
forge script script/Deploy.s.sol --rpc-url fuji                # simulate against Fuji first
forge script script/Deploy.s.sol --rpc-url fuji --broadcast    # the real deployment
unset OPERATOR_PRIVATE_KEY
```

Then verify both (commands in `contracts/README.md`), put the two addresses into `THREAT_LEDGER_ADDRESS` and `BOUNTY_VAULT_ADDRESS`, and keep `contracts/broadcast/Deploy.s.sol/43113/run-latest.json` as the record (tx hashes). OPERATOR needs at least 3 EURC and a little AVAX; Fuji's base fee was tiny in the fork estimate.

## Decisions (read 2026-12-18)

- **OpenZeppelin Contracts v5.7.0** (latest stable; v5.8.0-rc.0 is a pre-release), tag commit `cab19933c33c2ad1d4c7a84864a3601dddfd16f3`. https://github.com/OpenZeppelin/openzeppelin-contracts/releases
- **`AccessControlDefaultAdminRules`** instead of plain `AccessControl` for both contracts: the docs call it the recommended extension for the default admin (single admin, two-step transfer with a delay; ours is 1 day). https://docs.openzeppelin.com/contracts/5.x/access-control
- **SafeERC20** for `transfer` and `transferFrom` (`safeTransfer`, `safeTransferFrom`), with a test token that returns false. https://docs.openzeppelin.com/contracts/5.x/api/token/erc20#SafeERC20
- **forge-std v1.18.0** (latest), tag commit `429be6ed31a005436cf769b5919680a53d3cefac`. https://github.com/foundry-rs/forge-std/releases
- **Solidity 0.8.39**, the last 0.8.x release (2026-11-19). 0.9.0 is out (2026-12-08), but OpenZeppelin 5.7's `^0.8.20` pragmas exclude it. https://github.com/ethereum/solidity/releases
- **Foundry 1.11.0**, libraries installed with `forge install --no-git` and vendored as plain files with explicit remappings (`auto_detect_remappings = false`), so CI builds without submodules. Soldeer is available but not needed for two pinned libraries. https://getfoundry.sh/config/compiler (`evm_version`, `optimizer`, `auto_detect_remappings`)
- **`evm_version = "cancun"`** for the Avalanche C-Chain (DECISIONS D11). https://build.avax.network/docs/dapps/toolchains/foundry
- **Deploy signer:** the Foundry docs recommend a keystore (`--account`) and list `vm.envUint` + `vm.startBroadcast(key)` as a supported option. The script supports both. The task asks for the env variable because the key already lives in the gitignored `.dev.vars` and in the Worker secret. https://getfoundry.sh/forge/deploying
- **Verification:** Routescan (Snowtrace) Etherscan-compatible endpoint per the task file; Builder Hub's own verifier (`--verifier custom --verifier-url https://build.avax.network/api/verify/43113/api`) as the documented alternative. https://build.avax.network/docs/tooling/contract-verification
- **ABIs for viem:** generated modules with a const assertion (`as const`), which viem needs for ABI type inference. https://viem.sh/docs/typescript

## Not done in this pass

- No Fuji broadcast and no verification (needs approval).
- CI does not yet run `node scripts/export-abis.mjs --check` (`.github/workflows/ci.yml` is not this task's file; see the report).
