// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {
    AccessControlDefaultAdminRules
} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";

/// @title ThreatLedger
/// @notice A shared, append-only list of attacker wallets. Registered reporters (companies) record an
/// attacker address together with the sha256 of the off-chain evidence (request log excerpt, tx hash)
/// that proves it. Other contracts read it through `isReported`, so a reported wallet is refused
/// everywhere that checks the list, not only on a dashboard.
/// @dev Labels are short public categories such as `ctf-participant`; they never carry an IP hash or
/// personal data. The default admin follows OpenZeppelin's AccessControlDefaultAdminRules (single
/// admin, two-step transfer with a delay).
contract ThreatLedger is AccessControlDefaultAdminRules {
    /// @notice Role of the companies that may report attackers.
    bytes32 public constant REPORTER_ROLE = keccak256("REPORTER_ROLE");

    /// @notice Delay before a scheduled default admin transfer can be accepted.
    uint48 public constant ADMIN_TRANSFER_DELAY = 1 days;

    /// @notice Number of distinct pieces of evidence recorded against an attacker.
    mapping(address attacker => uint256 count) public reportCount;

    /// @notice Display name of a registered reporter, e.g. "Potemkin (demo)".
    mapping(address reporter => string name) public reporterName;

    /// @notice The reporter that recorded a given (attacker, evidenceHash) pair; zero if none.
    mapping(address attacker => mapping(bytes32 evidenceHash => address reporter)) public reportedBy;

    /// @notice Emitted when the admin registers (or renames) a reporter.
    event ReporterRegistered(address indexed reporter, string name);

    /// @notice Emitted for every accepted report.
    event Reported(
        address indexed attacker,
        address indexed reporter,
        bytes32 indexed evidenceHash,
        string label,
        uint256 timestamp
    );

    /// @notice The (attacker, evidenceHash) pair has already been reported.
    error DuplicateReport();

    /// @notice An address argument was the zero address.
    error ZeroAddress();

    /// @notice The evidence hash was zero.
    error EmptyEvidence();

    /// @notice The reporter name was empty.
    error EmptyName();

    /// @param admin The default admin, who registers reporters.
    constructor(address admin) AccessControlDefaultAdminRules(ADMIN_TRANSFER_DELAY, admin) {}

    /// @notice Grants `REPORTER_ROLE` to `reporter` under a display `name`. Calling it again for the
    /// same reporter updates the name. Revoke with `revokeRole(REPORTER_ROLE, reporter)`.
    function registerReporter(address reporter, string calldata name) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (reporter == address(0)) revert ZeroAddress();
        if (bytes(name).length == 0) revert EmptyName();
        reporterName[reporter] = name;
        _grantRole(REPORTER_ROLE, reporter);
        emit ReporterRegistered(reporter, name);
    }

    /// @notice Records `attacker` with the sha256 of its evidence. Each (attacker, evidenceHash) pair
    /// is accepted once, whoever reports it.
    /// @param label A short public category (`ctf-participant`, `potemkin-demo-attacker`); never personal data.
    function report(address attacker, bytes32 evidenceHash, string calldata label) external onlyRole(REPORTER_ROLE) {
        if (attacker == address(0)) revert ZeroAddress();
        if (evidenceHash == bytes32(0)) revert EmptyEvidence();
        if (reportedBy[attacker][evidenceHash] != address(0)) revert DuplicateReport();

        reportedBy[attacker][evidenceHash] = msg.sender;
        reportCount[attacker] += 1;
        emit Reported(attacker, msg.sender, evidenceHash, label, block.timestamp);
    }

    /// @notice Whether `attacker` has at least one report.
    function isReported(address attacker) external view returns (bool) {
        return reportCount[attacker] != 0;
    }
}
