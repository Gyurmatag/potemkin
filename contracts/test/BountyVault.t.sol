// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {
    IAccessControlDefaultAdminRules
} from "@openzeppelin/contracts/access/extensions/IAccessControlDefaultAdminRules.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {ThreatLedger} from "../src/ThreatLedger.sol";
import {BountyVault} from "../src/BountyVault.sol";
import {MockEURC, FalseReturnToken} from "./mocks/MockEURC.sol";

contract BountyVaultTest is Test {
    ThreatLedger internal ledger;
    BountyVault internal vault;
    MockEURC internal eurc;

    address internal operator = makeAddr("operator");
    address internal reporter = makeAddr("reporter");
    address internal funder = makeAddr("funder");
    address internal solver = makeAddr("solver");
    address internal attacker = makeAddr("attacker");
    address internal stranger = makeAddr("stranger");

    /// 1 EURC with 6 decimals (BOUNTY_EURC demo default).
    uint256 internal constant BOUNTY = 1_000_000;
    /// 3 EURC, the vault funding of script/Deploy.s.sol.
    uint256 internal constant FUNDING = 3_000_000;
    bytes32 internal constant CLAIM_ID = keccak256("submission-1");
    bytes32 internal immutable EVIDENCE = sha256("canary drain evidence");

    event Claimed(address indexed to, bytes32 indexed claimId, uint256 amount);
    event Funded(address indexed from, uint256 amount);

    function setUp() public {
        eurc = new MockEURC();
        ledger = new ThreatLedger(operator);
        vault = new BountyVault(ledger, IERC20(address(eurc)), operator);

        vm.prank(operator);
        ledger.registerReporter(reporter, "Potemkin (demo)");

        eurc.mint(funder, 10 * FUNDING);
        vm.startPrank(funder);
        eurc.approve(address(vault), FUNDING);
        vault.fund(FUNDING);
        vm.stopPrank();
    }

    function _reportAttacker() internal {
        vm.prank(reporter);
        ledger.report(attacker, EVIDENCE, "ctf-participant");
    }

    // ---------------------------------------------------------------- constructor and roles

    function test_Constructor_WiresLedgerTokenAndRoles() public view {
        assertEq(address(vault.ledger()), address(ledger));
        assertEq(address(vault.eurc()), address(eurc));
        assertEq(vault.defaultAdmin(), operator);
        assertTrue(vault.hasRole(vault.OPERATOR_ROLE(), operator));
        assertEq(vault.OPERATOR_ROLE(), keccak256("OPERATOR_ROLE"));
        assertEq(vault.defaultAdminDelay(), 1 days);
    }

    function test_Constructor_RevertsOnZeroLedger() public {
        vm.expectRevert(BountyVault.ZeroAddress.selector);
        new BountyVault(ThreatLedger(address(0)), IERC20(address(eurc)), operator);
    }

    function test_Constructor_RevertsOnZeroToken() public {
        vm.expectRevert(BountyVault.ZeroAddress.selector);
        new BountyVault(ledger, IERC20(address(0)), operator);
    }

    function test_Constructor_RevertsOnZeroOperator() public {
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControlDefaultAdminRules.AccessControlInvalidDefaultAdmin.selector, address(0)
            )
        );
        new BountyVault(ledger, IERC20(address(eurc)), address(0));
    }

    // ---------------------------------------------------------------- fund

    function test_Fund_PullsTokensAndEmits() public {
        vm.startPrank(funder);
        eurc.approve(address(vault), BOUNTY);

        vm.expectEmit(true, false, false, true, address(vault));
        emit Funded(funder, BOUNTY);
        vault.fund(BOUNTY);
        vm.stopPrank();

        assertEq(vault.balance(), FUNDING + BOUNTY);
        assertEq(eurc.balanceOf(address(vault)), FUNDING + BOUNTY);
        assertEq(eurc.balanceOf(funder), 10 * FUNDING - FUNDING - BOUNTY);
    }

    function test_Fund_RevertsOnZeroAmount() public {
        vm.prank(funder);
        vm.expectRevert(BountyVault.ZeroAmount.selector);
        vault.fund(0);
    }

    function test_Fund_RevertsWithoutApproval() public {
        vm.prank(funder);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(vault), 0, BOUNTY)
        );
        vault.fund(BOUNTY);
    }

    function test_Fund_RevertsWhenTokenReturnsFalse() public {
        FalseReturnToken token = new FalseReturnToken();
        BountyVault falseVault = new BountyVault(ledger, IERC20(address(token)), operator);

        vm.prank(funder);
        vm.expectRevert(abi.encodeWithSelector(SafeERC20.SafeERC20FailedOperation.selector, address(token)));
        falseVault.fund(BOUNTY);
    }

    // ---------------------------------------------------------------- claim: success

    function test_Claim_PaysOnceAndEmits() public {
        vm.expectEmit(true, true, false, true, address(vault));
        emit Claimed(solver, CLAIM_ID, BOUNTY);

        vm.prank(operator);
        vault.claim(solver, CLAIM_ID, BOUNTY);

        assertEq(eurc.balanceOf(solver), BOUNTY);
        assertEq(vault.balance(), FUNDING - BOUNTY);
        assertTrue(vault.hasClaimed(solver));
    }

    function test_Claim_RotatedOperatorCanPayAndOldCannot() public {
        address newOperator = makeAddr("newOperator");
        bytes32 role = vault.OPERATOR_ROLE();
        vm.startPrank(operator);
        vault.grantRole(role, newOperator);
        vault.revokeRole(role, operator);
        vm.stopPrank();

        vm.prank(newOperator);
        vault.claim(solver, CLAIM_ID, BOUNTY);
        assertEq(eurc.balanceOf(solver), BOUNTY);

        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, operator, role)
        );
        vm.prank(operator);
        vault.claim(stranger, CLAIM_ID, BOUNTY);
    }

    // ---------------------------------------------------------------- claim: every revert branch

    /// The demo's on-chain scene: a wallet the ThreatLedger lists is refused by the vault.
    function test_Claim_RevertsForReportedAttacker() public {
        _reportAttacker();

        vm.prank(operator);
        vm.expectRevert(BountyVault.ReportedAttacker.selector);
        vault.claim(attacker, CLAIM_ID, BOUNTY);

        assertEq(eurc.balanceOf(attacker), 0);
        assertEq(vault.balance(), FUNDING);
        assertFalse(vault.hasClaimed(attacker));
    }

    function test_Claim_ReportedAttackerWinsOverAlreadyClaimed() public {
        vm.prank(operator);
        vault.claim(attacker, CLAIM_ID, BOUNTY);

        _reportAttacker();

        vm.prank(operator);
        vm.expectRevert(BountyVault.ReportedAttacker.selector);
        vault.claim(attacker, keccak256("submission-2"), BOUNTY);
    }

    function test_Claim_RevertsWhenAlreadyClaimed() public {
        vm.startPrank(operator);
        vault.claim(solver, CLAIM_ID, BOUNTY);

        vm.expectRevert(BountyVault.AlreadyClaimed.selector);
        vault.claim(solver, keccak256("submission-2"), BOUNTY);
        vm.stopPrank();

        assertEq(eurc.balanceOf(solver), BOUNTY);
    }

    function test_Claim_RevertsForNonOperator() public {
        bytes32 role = vault.OPERATOR_ROLE();
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, stranger, role)
        );
        vm.prank(stranger);
        vault.claim(stranger, CLAIM_ID, BOUNTY);
    }

    function test_Claim_ReporterIsNotAnOperator() public {
        bytes32 role = vault.OPERATOR_ROLE();
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, reporter, role)
        );
        vm.prank(reporter);
        vault.claim(solver, CLAIM_ID, BOUNTY);
    }

    function test_Claim_RevertsOnZeroRecipient() public {
        vm.prank(operator);
        vm.expectRevert(BountyVault.ZeroAddress.selector);
        vault.claim(address(0), CLAIM_ID, BOUNTY);
    }

    function test_Claim_RevertsOnZeroAmount() public {
        vm.prank(operator);
        vm.expectRevert(BountyVault.ZeroAmount.selector);
        vault.claim(solver, CLAIM_ID, 0);
    }

    function test_Claim_RevertsWhenVaultIsShort() public {
        vm.prank(operator);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientBalance.selector, address(vault), FUNDING, FUNDING + 1)
        );
        vault.claim(solver, CLAIM_ID, FUNDING + 1);

        assertFalse(vault.hasClaimed(solver));
    }

    function test_Claim_RevertsWhenTokenReturnsFalse() public {
        FalseReturnToken token = new FalseReturnToken();
        BountyVault falseVault = new BountyVault(ledger, IERC20(address(token)), operator);

        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(SafeERC20.SafeERC20FailedOperation.selector, address(token)));
        falseVault.claim(solver, CLAIM_ID, BOUNTY);

        assertFalse(falseVault.hasClaimed(solver));
    }

    // ---------------------------------------------------------------- fuzz

    function testFuzz_Claim_PaysAnyAmountUpToBalance(address to, uint256 amount) public {
        vm.assume(to != address(0) && to != address(vault) && to != attacker);
        amount = bound(amount, 1, FUNDING);
        uint256 before = eurc.balanceOf(to);

        vm.prank(operator);
        vault.claim(to, CLAIM_ID, amount);

        assertEq(eurc.balanceOf(to), before + amount);
        assertEq(vault.balance(), FUNDING - amount);
        assertTrue(vault.hasClaimed(to));
    }

    function testFuzz_Claim_AnyReportedAddressIsRefused(address to, bytes32 evidence) public {
        vm.assume(to != address(0) && evidence != bytes32(0));
        vm.prank(reporter);
        ledger.report(to, evidence, "ctf-participant");

        vm.prank(operator);
        vm.expectRevert(BountyVault.ReportedAttacker.selector);
        vault.claim(to, CLAIM_ID, BOUNTY);
    }
}
