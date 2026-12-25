// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {SeasonAnchor} from "../src/SeasonAnchor.sol";
import {DeploySeasonAnchor} from "../script/Deploy.s.sol";

interface Vm {
    function prank(address msgSender) external;
    function expectRevert(bytes calldata revertData) external;
    function expectEmit(bool checkTopic1, bool checkTopic2, bool checkTopic3, bool checkData) external;
    function warp(uint256 newTimestamp) external;
    function deal(address account, uint256 newBalance) external;
    function chainId(uint256 newChainId) external;
    function assume(bool condition) external pure;
}

/**
 * @title SeasonAnchorTest
 * @notice 외부 submodule(forge-std) 없이 오프라인 실행 가능한 Foundry 테스트 스위트.
 */
contract SeasonAnchorTest {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal constant ADMIN = address(0xA11CE);
    address internal constant OTHER_ADMIN = address(0xB0B);
    address internal constant ATTACKER = address(0xBAD);

    uint16 internal constant SEASON_2027_S1 = 20271;
    bytes32 internal constant POLICY_HASH = keccak256("season-badge-policy-v1-canonical");

    SeasonAnchor internal anchor;

    event SeasonAnchored(
        uint16 indexed seasonId,
        bytes32 indexed merkleRoot,
        bytes32 indexed policyHash,
        uint32 totalEligible,
        uint64 anchoredAt,
        address committer
    );

    function setUp() public {
        vm.warp(1_800_000_000);
        anchor = new SeasonAnchor(ADMIN);
    }

    function _hashSortedPair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return a <= b ? keccak256(abi.encodePacked(a, b)) : keccak256(abi.encodePacked(b, a));
    }

    function test_CommitSeasonSuccess() public {
        bytes32 root = keccak256("sample-root-2027-s1");

        vm.expectEmit(true, true, true, true);
        emit SeasonAnchored(SEASON_2027_S1, root, POLICY_HASH, 42, uint64(block.timestamp), ADMIN);

        vm.prank(ADMIN);
        anchor.commitSeason(SEASON_2027_S1, root, POLICY_HASH, 42);

        require(anchor.isAnchored(SEASON_2027_S1), "season should be anchored");

        (bytes32 storedRoot, bytes32 storedPolicy, uint32 totalEligible, uint64 anchoredAt) =
            anchor.anchored(SEASON_2027_S1);
        require(storedRoot == root, "merkleRoot mismatch");
        require(storedPolicy == POLICY_HASH, "policyHash mismatch");
        require(totalEligible == 42, "totalEligible mismatch");
        require(anchoredAt == uint64(block.timestamp), "anchoredAt mismatch");
    }

    function test_RevertWhenUnauthorizedCommit() public {
        bytes32 root = keccak256("unauthorized-root");
        bytes32 role = anchor.SEASON_ADMIN_ROLE();

        vm.expectRevert(abi.encodeWithSelector(SeasonAnchor.Unauthorized.selector, role, ATTACKER));
        vm.prank(ATTACKER);
        anchor.commitSeason(SEASON_2027_S1, root, POLICY_HASH, 30);
    }

    function test_RevertWhenDuplicateCommit() public {
        bytes32 root1 = keccak256("root-1");
        bytes32 root2 = keccak256("root-2");

        vm.prank(ADMIN);
        anchor.commitSeason(SEASON_2027_S1, root1, POLICY_HASH, 35);

        vm.expectRevert(abi.encodeWithSelector(SeasonAnchor.SeasonAlreadyAnchored.selector, SEASON_2027_S1));
        vm.prank(ADMIN);
        anchor.commitSeason(SEASON_2027_S1, root2, POLICY_HASH, 36);
    }

    function test_RevertWhenInvalidInputs() public {
        bytes32 root = keccak256("valid-root");

        vm.expectRevert(abi.encodeWithSelector(SeasonAnchor.InvalidSeasonId.selector));
        vm.prank(ADMIN);
        anchor.commitSeason(0, root, POLICY_HASH, 30);

        vm.expectRevert(abi.encodeWithSelector(SeasonAnchor.InvalidMerkleRoot.selector));
        vm.prank(ADMIN);
        anchor.commitSeason(SEASON_2027_S1, bytes32(0), POLICY_HASH, 30);

        vm.expectRevert(abi.encodeWithSelector(SeasonAnchor.InvalidPolicyHash.selector));
        vm.prank(ADMIN);
        anchor.commitSeason(SEASON_2027_S1, root, bytes32(0), 30);
    }

    function test_PauseBlocksCommitAndUnpauseRestores() public {
        bytes32 root = keccak256("paused-root");

        vm.prank(ADMIN);
        anchor.pause();
        require(anchor.paused(), "should be paused");

        vm.expectRevert(abi.encodeWithSelector(SeasonAnchor.ContractPaused.selector));
        vm.prank(ADMIN);
        anchor.commitSeason(SEASON_2027_S1, root, POLICY_HASH, 30);

        vm.prank(ADMIN);
        anchor.unpause();
        require(!anchor.paused(), "should be unpaused");

        vm.prank(ADMIN);
        anchor.commitSeason(SEASON_2027_S1, root, POLICY_HASH, 30);
        require(anchor.isAnchored(SEASON_2027_S1), "should commit after unpause");
    }

    function test_RoleGrantAndRevoke() public {
        bytes32 seasonRole = anchor.SEASON_ADMIN_ROLE();

        vm.prank(ADMIN);
        anchor.grantRole(seasonRole, OTHER_ADMIN);
        require(anchor.hasRole(seasonRole, OTHER_ADMIN), "OTHER_ADMIN should have role");

        vm.prank(OTHER_ADMIN);
        anchor.commitSeason(20272, keccak256("r-20272"), POLICY_HASH, 50);
        require(anchor.isAnchored(20272), "OTHER_ADMIN commit should succeed");

        vm.prank(ADMIN);
        anchor.revokeRole(seasonRole, OTHER_ADMIN);
        require(!anchor.hasRole(seasonRole, OTHER_ADMIN), "OTHER_ADMIN role should be revoked");

        vm.expectRevert(abi.encodeWithSelector(SeasonAnchor.Unauthorized.selector, seasonRole, OTHER_ADMIN));
        vm.prank(OTHER_ADMIN);
        anchor.commitSeason(20281, keccak256("r-20281"), POLICY_HASH, 50);
    }

    function test_VerifyProofThreeLeafSortedTree() public {
        bytes32 p1 = keccak256("cmt-season-v1|pepper|2027-S1|tutor-1");
        bytes32 p2 = keccak256("cmt-season-v1|pepper|2027-S1|tutor-2");
        bytes32 p3 = keccak256("cmt-season-v1|pepper|2027-S1|tutor-3");

        bytes32 l1 = anchor.computeLeaf(SEASON_2027_S1, p1, 5);
        bytes32 l2 = anchor.computeLeaf(SEASON_2027_S1, p2, 4);
        bytes32 l3 = anchor.computeLeaf(SEASON_2027_S1, p3, 1);

        // Sort leaves ascending as off-chain builder does
        bytes32[3] memory leaves = [l1, l2, l3];
        if (leaves[0] > leaves[1]) (leaves[0], leaves[1]) = (leaves[1], leaves[0]);
        if (leaves[1] > leaves[2]) (leaves[1], leaves[2]) = (leaves[2], leaves[1]);
        if (leaves[0] > leaves[1]) (leaves[0], leaves[1]) = (leaves[1], leaves[0]);

        bytes32 pair01 = _hashSortedPair(leaves[0], leaves[1]);
        bytes32 root = _hashSortedPair(pair01, leaves[2]);

        vm.prank(ADMIN);
        anchor.commitSeason(SEASON_2027_S1, root, POLICY_HASH, 3);

        // Valid proofs for all 3 leaves
        bytes32[] memory proof0 = new bytes32[](2);
        proof0[0] = leaves[1];
        proof0[1] = leaves[2];
        require(anchor.verifyProof(SEASON_2027_S1, leaves[0], proof0), "leaf 0 proof should pass");

        bytes32[] memory proof1 = new bytes32[](2);
        proof1[0] = leaves[0];
        proof1[1] = leaves[2];
        require(anchor.verifyProof(SEASON_2027_S1, leaves[1], proof1), "leaf 1 proof should pass");

        bytes32[] memory proof2 = new bytes32[](1);
        proof2[0] = pair01;
        require(anchor.verifyProof(SEASON_2027_S1, leaves[2], proof2), "leaf 2 proof should pass");

        // Invalid: tampered tierCode leaf
        bytes32 forgedLeaf = anchor.computeLeaf(SEASON_2027_S1, p3, 5);
        require(!anchor.verifyProof(SEASON_2027_S1, forgedLeaf, proof2), "forged tier must fail");

        // Invalid: unanchored season
        require(!anchor.verifyProof(20282, leaves[0], proof0), "unanchored season must fail");

        // Invalid: corrupted proof sibling
        proof0[0] = keccak256("tampered-sibling");
        require(!anchor.verifyProof(SEASON_2027_S1, leaves[0], proof0), "tampered proof must fail");
    }

    function test_RejectsEthTransfers() public {
        vm.deal(ADMIN, 1 ether);
        vm.prank(ADMIN);
        (bool ok, ) = address(anchor).call{value: 0.1 ether}("");
        require(!ok, "contract must not accept ETH");
        require(address(anchor).balance == 0, "balance must remain 0");
    }

    function test_DeployScriptRevertsOnBaseMainnet() public {
        DeploySeasonAnchor deployer = new DeploySeasonAnchor();
        vm.chainId(8453);
        vm.expectRevert(abi.encodeWithSelector(DeploySeasonAnchor.MainnetDeploymentForbidden.selector));
        deployer.run();
    }

    function test_DeployScriptRevertsOnUnknownChain() public {
        DeploySeasonAnchor deployer = new DeploySeasonAnchor();
        vm.chainId(1);
        vm.expectRevert(abi.encodeWithSelector(DeploySeasonAnchor.UnsupportedChainId.selector, 1));
        deployer.run();
    }

    function testFuzz_CommitAndVerifyTwoLeafTree(
        uint16 seasonId,
        bytes32 pseudoA,
        bytes32 pseudoB,
        uint8 rawTierA,
        uint8 rawTierB,
        bytes32 policyHash
    ) public {
        vm.assume(seasonId != 0);
        vm.assume(policyHash != bytes32(0));
        vm.assume(pseudoA != pseudoB);

        uint8 tierA = (rawTierA % 5) + 1;
        uint8 tierB = (rawTierB % 5) + 1;

        bytes32 leafA = anchor.computeLeaf(seasonId, pseudoA, tierA);
        bytes32 leafB = anchor.computeLeaf(seasonId, pseudoB, tierB);
        bytes32 root = _hashSortedPair(leafA, leafB);
        vm.assume(root != bytes32(0));

        vm.prank(ADMIN);
        anchor.commitSeason(seasonId, root, policyHash, 2);

        bytes32[] memory proofForA = new bytes32[](1);
        proofForA[0] = leafB;
        require(anchor.verifyProof(seasonId, leafA, proofForA), "fuzz proof A must pass");

        bytes32[] memory proofForB = new bytes32[](1);
        proofForB[0] = leafA;
        require(anchor.verifyProof(seasonId, leafB, proofForB), "fuzz proof B must pass");
    }

    function testFuzz_InvalidProofAlwaysFails(
        uint16 seasonId,
        bytes32 leafA,
        bytes32 leafB,
        bytes32 forgedLeaf,
        bytes32 policyHash
    ) public {
        vm.assume(seasonId != 0);
        vm.assume(policyHash != bytes32(0));
        vm.assume(forgedLeaf != leafA && forgedLeaf != leafB);

        bytes32 root = _hashSortedPair(leafA, leafB);
        vm.assume(root != bytes32(0));

        vm.prank(ADMIN);
        anchor.commitSeason(seasonId, root, policyHash, 2);

        bytes32[] memory proof = new bytes32[](1);
        proof[0] = leafB;
        require(!anchor.verifyProof(seasonId, forgedLeaf, proof), "forged leaf must always fail");
    }
}
