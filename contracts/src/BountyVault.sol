// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {
    AccessControlDefaultAdminRules
} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {ThreatLedger} from "./ThreatLedger.sol";

/// @title BountyVault
/// @notice Holds the CTF bounty in EURC and pays a valid real-flag submission once per address.
/// A wallet that the shared ThreatLedger lists as an attacker is refused on-chain (`ReportedAttacker`),
/// which is the proof that contracts, not just dashboards, read the shared list.
/// @dev The operator key (the backend's ChainWriter) holds `OPERATOR_ROLE` and the default admin role;
/// the admin can rotate the operator with `grantRole`/`revokeRole`. EURC has 6 decimals.
contract BountyVault is AccessControlDefaultAdminRules {
    using SafeERC20 for IERC20;

    /// @notice Role allowed to pay out claims.
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    /// @notice Delay before a scheduled default admin transfer can be accepted.
    uint48 public constant ADMIN_TRANSFER_DELAY = 1 days;

    /// @notice The shared list of reported attacker wallets.
    ThreatLedger public immutable ledger;

    /// @notice The bounty token (EURC).
    IERC20 public immutable eurc;

    /// @notice Whether an address has already received a bounty.
    mapping(address recipient => bool claimed) public hasClaimed;

    /// @notice Emitted when a bounty is paid.
    event Claimed(address indexed to, bytes32 indexed claimId, uint256 amount);

    /// @notice Emitted when someone adds EURC to the vault.
    event Funded(address indexed from, uint256 amount);

    /// @notice The recipient is listed in the ThreatLedger.
    error ReportedAttacker();

    /// @notice The recipient has already received a bounty.
    error AlreadyClaimed();

    /// @notice An address argument was the zero address.
    error ZeroAddress();

    /// @notice The amount was zero.
    error ZeroAmount();

    /// @param ledger_ The ThreatLedger to consult before every payout.
    /// @param eurc_ The bounty token (EURC on Fuji: 0x5E44db7996c682E92a960b65AC713a54AD815c6B).
    /// @param operator The key that pays claims; it is also the default admin.
    constructor(ThreatLedger ledger_, IERC20 eurc_, address operator)
        AccessControlDefaultAdminRules(ADMIN_TRANSFER_DELAY, operator)
    {
        if (address(ledger_) == address(0) || address(eurc_) == address(0)) revert ZeroAddress();
        ledger = ledger_;
        eurc = eurc_;
        _grantRole(OPERATOR_ROLE, operator);
    }

    /// @notice Pays `amount` EURC (6 decimals) to `to` for a verified real-flag submission.
    /// @param claimId Off-chain submission id (idempotency and audit key), echoed in `Claimed`.
    function claim(address to, bytes32 claimId, uint256 amount) external onlyRole(OPERATOR_ROLE) {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (ledger.isReported(to)) revert ReportedAttacker();
        if (hasClaimed[to]) revert AlreadyClaimed();

        hasClaimed[to] = true;
        emit Claimed(to, claimId, amount);
        eurc.safeTransfer(to, amount);
    }

    /// @notice Moves `amount` EURC from the caller into the vault. The caller approves the vault first.
    function fund(uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        emit Funded(msg.sender, amount);
        eurc.safeTransferFrom(msg.sender, address(this), amount);
    }

    /// @notice The EURC balance available for bounties.
    function balance() external view returns (uint256) {
        return eurc.balanceOf(address(this));
    }
}
