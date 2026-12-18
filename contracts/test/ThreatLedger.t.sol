// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {
    IAccessControlDefaultAdminRules
} from "@openzeppelin/contracts/access/extensions/IAccessControlDefaultAdminRules.sol";

import {ThreatLedger} from "../src/ThreatLedger.sol";

contract ThreatLedgerTest is Test {
    ThreatLedger internal ledger;

    address internal admin = makeAddr("admin");
    address internal reporter = makeAddr("reporter");
    address internal partner = makeAddr("partner");
    address internal attacker = makeAddr("attacker");
    address internal stranger = makeAddr("stranger");

    bytes32 internal immutable EVIDENCE = sha256("request log excerpt + drain tx hash");
    bytes32 internal immutable EVIDENCE_2 = sha256("second drain");
    string internal constant LABEL = "ctf-participant";

    event ReporterRegistered(address indexed reporter, string name);
    event Reported(
        address indexed attacker,
        address indexed reporter,
        bytes32 indexed evidenceHash,
        string label,
        uint256 timestamp
    );

    function setUp() public {
        ledger = new ThreatLedger(admin);
        vm.prank(admin);
        ledger.registerReporter(reporter, "Potemkin (demo)");
    }

    // ---------------------------------------------------------------- constructor and roles

    function test_Constructor_SetsDefaultAdmin() public view {
        assertEq(ledger.defaultAdmin(), admin);
        assertTrue(ledger.hasRole(ledger.DEFAULT_ADMIN_ROLE(), admin));
        assertEq(ledger.defaultAdminDelay(), ledger.ADMIN_TRANSFER_DELAY());
        assertEq(ledger.ADMIN_TRANSFER_DELAY(), 1 days);
        assertEq(ledger.REPORTER_ROLE(), keccak256("REPORTER_ROLE"));
        assertEq(ledger.getRoleAdmin(ledger.REPORTER_ROLE()), ledger.DEFAULT_ADMIN_ROLE());
    }

    function test_Constructor_RevertsOnZeroAdmin() public {
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControlDefaultAdminRules.AccessControlInvalidDefaultAdmin.selector, address(0)
            )
        );
        new ThreatLedger(address(0));
    }

    function test_DefaultAdmin_CannotBeGrantedDirectly() public {
        bytes32 adminRole = ledger.DEFAULT_ADMIN_ROLE();
        vm.prank(admin);
        vm.expectRevert(IAccessControlDefaultAdminRules.AccessControlEnforcedDefaultAdminRules.selector);
        ledger.grantRole(adminRole, stranger);
    }

    function test_DefaultAdmin_TwoStepTransferWithDelay() public {
        vm.prank(admin);
        ledger.beginDefaultAdminTransfer(stranger);
        (address pending, uint48 schedule) = ledger.pendingDefaultAdmin();
        assertEq(pending, stranger);
        assertEq(schedule, block.timestamp + ledger.ADMIN_TRANSFER_DELAY());

        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControlDefaultAdminRules.AccessControlEnforcedDefaultAdminDelay.selector, schedule
            )
        );
        ledger.acceptDefaultAdminTransfer();

        vm.warp(uint256(schedule) + 1);
        vm.prank(stranger);
        ledger.acceptDefaultAdminTransfer();
        assertEq(ledger.defaultAdmin(), stranger);
        assertFalse(ledger.hasRole(ledger.DEFAULT_ADMIN_ROLE(), admin));
    }

    // ---------------------------------------------------------------- registerReporter

    function test_RegisterReporter_GrantsRoleStoresNameAndEmits() public {
        vm.expectEmit(true, false, false, true, address(ledger));
        emit ReporterRegistered(partner, "Partner company (demo)");

        vm.prank(admin);
        ledger.registerReporter(partner, "Partner company (demo)");

        assertTrue(ledger.hasRole(ledger.REPORTER_ROLE(), partner));
        assertEq(ledger.reporterName(partner), "Partner company (demo)");
    }

    function test_RegisterReporter_AgainRenames() public {
        vm.expectEmit(true, false, false, true, address(ledger));
        emit ReporterRegistered(reporter, "Potemkin");

        vm.prank(admin);
        ledger.registerReporter(reporter, "Potemkin");

        assertEq(ledger.reporterName(reporter), "Potemkin");
        assertTrue(ledger.hasRole(ledger.REPORTER_ROLE(), reporter));
    }

    function test_RegisterReporter_RevertsForNonAdmin() public {
        bytes32 adminRole = ledger.DEFAULT_ADMIN_ROLE();
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, reporter, adminRole)
        );
        vm.prank(reporter);
        ledger.registerReporter(partner, "Partner company (demo)");
    }

    function test_RegisterReporter_RevertsOnZeroAddress() public {
        vm.prank(admin);
        vm.expectRevert(ThreatLedger.ZeroAddress.selector);
        ledger.registerReporter(address(0), "Nobody");
    }

    function test_RegisterReporter_RevertsOnEmptyName() public {
        vm.prank(admin);
        vm.expectRevert(ThreatLedger.EmptyName.selector);
        ledger.registerReporter(partner, "");
    }

    // ---------------------------------------------------------------- report

    function test_Report_IncrementsCountAndEmits() public {
        vm.warp(1_797_600_000);
        vm.expectEmit(true, true, true, true, address(ledger));
        emit Reported(attacker, reporter, EVIDENCE, LABEL, 1_797_600_000);

        vm.prank(reporter);
        ledger.report(attacker, EVIDENCE, LABEL);

        assertEq(ledger.reportCount(attacker), 1);
        assertTrue(ledger.isReported(attacker));
        assertEq(ledger.reportedBy(attacker, EVIDENCE), reporter);
    }

    function test_Report_DistinctEvidenceAccumulatesAcrossReporters() public {
        vm.prank(admin);
        ledger.registerReporter(partner, "Partner company (demo)");

        vm.prank(reporter);
        ledger.report(attacker, EVIDENCE, LABEL);
        vm.prank(partner);
        ledger.report(attacker, EVIDENCE_2, "potemkin-demo-attacker");

        assertEq(ledger.reportCount(attacker), 2);
        assertEq(ledger.reportedBy(attacker, EVIDENCE), reporter);
        assertEq(ledger.reportedBy(attacker, EVIDENCE_2), partner);
    }

    function test_Report_SameEvidenceForAnotherAttackerIsAccepted() public {
        vm.startPrank(reporter);
        ledger.report(attacker, EVIDENCE, LABEL);
        ledger.report(stranger, EVIDENCE, LABEL);
        vm.stopPrank();

        assertEq(ledger.reportCount(attacker), 1);
        assertEq(ledger.reportCount(stranger), 1);
    }

    function test_Report_RevertsOnDuplicatePair() public {
        vm.startPrank(reporter);
        ledger.report(attacker, EVIDENCE, LABEL);
        vm.expectRevert(ThreatLedger.DuplicateReport.selector);
        ledger.report(attacker, EVIDENCE, "another-label");
        vm.stopPrank();

        assertEq(ledger.reportCount(attacker), 1);
    }

    function test_Report_RevertsOnDuplicatePairFromAnotherReporter() public {
        vm.prank(admin);
        ledger.registerReporter(partner, "Partner company (demo)");

        vm.prank(reporter);
        ledger.report(attacker, EVIDENCE, LABEL);

        vm.prank(partner);
        vm.expectRevert(ThreatLedger.DuplicateReport.selector);
        ledger.report(attacker, EVIDENCE, LABEL);
    }

    function test_Report_RevertsForNonReporter() public {
        bytes32 reporterRole = ledger.REPORTER_ROLE();
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, stranger, reporterRole)
        );
        vm.prank(stranger);
        ledger.report(attacker, EVIDENCE, LABEL);
    }

    function test_Report_AdminIsNotImplicitlyAReporter() public {
        bytes32 reporterRole = ledger.REPORTER_ROLE();
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, admin, reporterRole)
        );
        vm.prank(admin);
        ledger.report(attacker, EVIDENCE, LABEL);
    }

    function test_Report_RevertsAfterReporterRevoked() public {
        bytes32 reporterRole = ledger.REPORTER_ROLE();
        vm.prank(admin);
        ledger.revokeRole(reporterRole, reporter);

        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, reporter, reporterRole)
        );
        vm.prank(reporter);
        ledger.report(attacker, EVIDENCE, LABEL);
    }

    function test_Report_RevertsOnZeroAttacker() public {
        vm.prank(reporter);
        vm.expectRevert(ThreatLedger.ZeroAddress.selector);
        ledger.report(address(0), EVIDENCE, LABEL);
    }

    function test_Report_RevertsOnEmptyEvidence() public {
        vm.prank(reporter);
        vm.expectRevert(ThreatLedger.EmptyEvidence.selector);
        ledger.report(attacker, bytes32(0), LABEL);
    }

    // ---------------------------------------------------------------- views

    function test_Views_UnknownAddressIsNotReported() public view {
        assertEq(ledger.reportCount(stranger), 0);
        assertFalse(ledger.isReported(stranger));
        assertEq(ledger.reportedBy(stranger, EVIDENCE), address(0));
        assertEq(ledger.reporterName(stranger), "");
    }

    function testFuzz_Report_MarksAttackerReported(address who, bytes32 evidence) public {
        vm.assume(who != address(0) && evidence != bytes32(0));

        vm.prank(reporter);
        ledger.report(who, evidence, LABEL);

        assertTrue(ledger.isReported(who));
        assertEq(ledger.reportCount(who), 1);

        vm.prank(reporter);
        vm.expectRevert(ThreatLedger.DuplicateReport.selector);
        ledger.report(who, evidence, LABEL);
    }
}
