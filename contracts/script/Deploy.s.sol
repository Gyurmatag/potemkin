// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {ThreatLedger} from "../src/ThreatLedger.sol";
import {BountyVault} from "../src/BountyVault.sol";

/// @notice Deploys ThreatLedger and BountyVault on Avalanche Fuji with the OPERATOR key, registers the
/// two demo reporters and funds the vault with 3 EURC.
/// @dev The signer is never written to a file. Either export OPERATOR_PRIVATE_KEY (0x-prefixed) in the
/// shell, or leave it unset and pass a Foundry keystore account (`--account <name> --sender <OPERATOR>`):
///   forge script script/Deploy.s.sol --rpc-url fuji              (simulation, no transactions)
///   forge script script/Deploy.s.sol --rpc-url fuji --broadcast  (only after approval)
/// Gas price comes from the RPC at run time (Fuji fees are dynamic).
contract Deploy is Script {
    /// @notice Circle EURC on Avalanche Fuji (6 decimals), DECISIONS D11.
    address public constant FUJI_EURC = 0x5E44db7996c682E92a960b65AC713a54AD815c6B;

    /// @notice The second demo reporter (docs/WALLETS.md).
    address public constant REPORTER_2 = 0x5e9D825bD0C4e8108DC102D16Aa700DA31481203;

    /// @notice 3 EURC in 6-decimal units.
    uint256 public constant VAULT_FUNDING = 3_000_000;

    string public constant OPERATOR_REPORTER_NAME = "Potemkin (demo)";
    string public constant REPORTER_2_NAME = "Partner company (demo)";

    error ApproveFailed();

    /// @notice Neither OPERATOR_PRIVATE_KEY nor a `--account`/`--sender` signer was given.
    error MissingOperator();

    function run() external returns (ThreatLedger ledger, BountyVault vault) {
        uint256 operatorKey = vm.envOr("OPERATOR_PRIVATE_KEY", uint256(0));
        if (operatorKey != 0) vm.startBroadcast(operatorKey);
        else vm.startBroadcast();
        (, address operator,) = vm.readCallers();
        if (operator == DEFAULT_SENDER) revert MissingOperator();

        IERC20 eurc = IERC20(FUJI_EURC);
        console.log("Chain id:", block.chainid);
        console.log("Operator:", operator);
        console.log("Operator EURC balance (6 decimals):", eurc.balanceOf(operator));

        ledger = new ThreatLedger(operator);
        vault = new BountyVault(ledger, eurc, operator);

        ledger.registerReporter(operator, OPERATOR_REPORTER_NAME);
        ledger.registerReporter(REPORTER_2, REPORTER_2_NAME);

        if (!eurc.approve(address(vault), VAULT_FUNDING)) revert ApproveFailed();
        vault.fund(VAULT_FUNDING);

        vm.stopBroadcast();

        console.log("THREAT_LEDGER_ADDRESS=", address(ledger));
        console.log("BOUNTY_VAULT_ADDRESS=", address(vault));
        console.log("Vault EURC balance (6 decimals):", vault.balance());
    }
}
