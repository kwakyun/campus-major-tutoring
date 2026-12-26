// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ISeasonAnchor, SeasonSbt} from "../src/SeasonSbt.sol";
import {DeploySeasonSbt} from "../script/Deploy.s.sol";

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
 * @notice 오프라인 자급자족 테스트용 MockSeasonAnchor (SeasonAnchor.sol과 동일한 sorted-pair keccak256).
 */
contract MockSeasonAnchor is ISeasonAnchor {
    struct AnchorRecord {
        bytes32 merkleRoot;
        bytes32 policyHash;
        uint32 totalEligible;
        uint64 anchoredAt;
    }

    mapping(uint16 => AnchorRecord) private _anchors;

    function setAnchor(uint16 seasonId, bytes32 merkleRoot, bytes32 policyHash, uint32 totalEligible)
        external
    {
        _anchors[seasonId] = AnchorRecord({
            merkleRoot: merkleRoot,
            policyHash: policyHash,
            totalEligible: totalEligible,
            anchoredAt: uint64(block.timestamp)
        });
    }

    function anchored(uint16 seasonId)
        external
        view
        returns (bytes32 merkleRoot, bytes32 policyHash, uint32 totalEligible, uint64 anchoredAt)
    {
        AnchorRecord memory rec = _anchors[seasonId];
        return (rec.merkleRoot, rec.policyHash, rec.totalEligible, rec.anchoredAt);
    }

    function verifyProof(uint16 seasonId, bytes32 leaf, bytes32[] calldata proof)
        external
        view
        returns (bool)
    {
        AnchorRecord memory rec = _anchors[seasonId];
        if (rec.anchoredAt == 0 || rec.merkleRoot == bytes32(0)) {
            return false;
        }
        bytes32 computed = leaf;
        uint256 len = proof.length;
        for (uint256 i = 0; i < len; ) {
            bytes32 sibling = proof[i];
            if (computed <= sibling) {
                computed = keccak256(abi.encodePacked(computed, sibling));
            } else {
                computed = keccak256(abi.encodePacked(sibling, computed));
            }
            unchecked {
                ++i;
            }
        }
        return computed == rec.merkleRoot;
    }
}

/**
 * @title SeasonSbtTest
 * @notice 외부 submodule(forge-std) 없이 오프라인 실행 가능한 ERC-5192 SeasonSbt Foundry 테스트.
 */
contract SeasonSbtTest {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal constant ADMIN = address(0xA11CE);
    address internal constant REVOKER = address(0x5AFE);
    address internal constant TUTOR_1 = address(0x1001);
    address internal constant TUTOR_2 = address(0x1002);
    address internal constant ATTACKER = address(0xBAD);

    uint16 internal constant SEASON_2027_S1 = 20271;
    bytes32 internal constant POLICY_HASH = keccak256("season-badge-policy-v1-canonical");
    bytes32 internal constant PSEUDO_1 = keccak256("cmt-season-v1|pepper|2027-S1|tutor-1");
    bytes32 internal constant PSEUDO_2 = keccak256("cmt-season-v1|pepper|2027-S1|tutor-2");
    bytes32 internal constant PSEUDO_3 = keccak256("cmt-season-v1|pepper|2027-S1|tutor-3");

    MockSeasonAnchor internal anchor;
    SeasonSbt internal sbt;

    bytes32 internal leaf1;
    bytes32 internal leaf2;
    bytes32 internal leaf3;
    bytes32[] internal proof1;
    bytes32[] internal proof2;

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Locked(uint256 tokenId);
    event SeasonBadgeClaimed(
        uint256 indexed tokenId,
        uint16 indexed seasonId,
        uint8 tierCode,
        bytes32 policyHash,
        address indexed recipient
    );
    event SeasonBadgeRevoked(
        uint256 indexed tokenId,
        bytes32 indexed reasonHash,
        address indexed revoker
    );

    function setUp() public {
        vm.warp(1_800_000_000);
        anchor = new MockSeasonAnchor();
        sbt = new SeasonSbt(ADMIN, REVOKER, address(anchor));

        leaf1 = sbt.computeLeaf(SEASON_2027_S1, PSEUDO_1, 5);
        leaf2 = sbt.computeLeaf(SEASON_2027_S1, PSEUDO_2, 3);
        leaf3 = sbt.computeLeaf(SEASON_2027_S1, PSEUDO_3, 1);

        // Sort 3 leaves ascending for deterministic tree matching off-chain builder
        bytes32[3] memory sorted = [leaf1, leaf2, leaf3];
        if (sorted[0] > sorted[1]) (sorted[0], sorted[1]) = (sorted[1], sorted[0]);
        if (sorted[1] > sorted[2]) (sorted[1], sorted[2]) = (sorted[2], sorted[1]);
        if (sorted[0] > sorted[1]) (sorted[0], sorted[1]) = (sorted[1], sorted[0]);

        bytes32 pair01 = _hashSortedPair(sorted[0], sorted[1]);
        bytes32 root = _hashSortedPair(pair01, sorted[2]);
        anchor.setAnchor(SEASON_2027_S1, root, POLICY_HASH, 3);

        proof1 = _buildProofForLeaf(leaf1, sorted, pair01);
        proof2 = _buildProofForLeaf(leaf2, sorted, pair01);
    }

    function _hashSortedPair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return a <= b ? keccak256(abi.encodePacked(a, b)) : keccak256(abi.encodePacked(b, a));
    }

    function _buildProofForLeaf(bytes32 target, bytes32[3] memory sorted, bytes32 pair01)
        internal
        pure
        returns (bytes32[] memory proof)
    {
        if (target == sorted[0]) {
            proof = new bytes32[](2);
            proof[0] = sorted[1];
            proof[1] = sorted[2];
        } else if (target == sorted[1]) {
            proof = new bytes32[](2);
            proof[0] = sorted[0];
            proof[1] = sorted[2];
        } else {
            proof = new bytes32[](1);
            proof[0] = pair01;
        }
    }

    function _containsSubstring(string memory haystack, string memory needle)
        internal
        pure
        returns (bool)
    {
        bytes memory h = bytes(haystack);
        bytes memory n = bytes(needle);
        if (n.length == 0 || n.length > h.length) return false;
        for (uint256 i = 0; i <= h.length - n.length; i++) {
            bool matched = true;
            for (uint256 j = 0; j < n.length; j++) {
                if (h[i + j] != n[j]) {
                    matched = false;
                    break;
                }
            }
            if (matched) return true;
        }
        return false;
    }

    function test_SupportsInterfacesErc165Erc721Erc5192() public view {
        require(sbt.supportsInterface(0x01ffc9a7), "ERC-165 must be supported");
        require(sbt.supportsInterface(0x80ac58cd), "ERC-721 must be supported");
        require(sbt.supportsInterface(0x5b5e139f), "ERC-721Metadata must be supported");
        require(sbt.supportsInterface(0xb45a3c0e), "ERC-5192 must be supported");
        require(!sbt.supportsInterface(0xffffffff), "0xffffffff must return false");
        require(!sbt.supportsInterface(0x12345678), "unknown interface must return false");
    }

    function test_ClaimSuccessLockedAndPiiZeroMetadata() public {
        uint256 expectedTokenId = sbt.computeTokenId(SEASON_2027_S1, PSEUDO_1);
        require(sbt.verifyProof(SEASON_2027_S1, PSEUDO_1, 5, proof1), "verifyProof must succeed");

        vm.expectEmit(true, true, true, true);
        emit Transfer(address(0), TUTOR_1, expectedTokenId);
        vm.expectEmit(false, false, false, true);
        emit Locked(expectedTokenId);
        vm.expectEmit(true, true, true, true);
        emit SeasonBadgeClaimed(expectedTokenId, SEASON_2027_S1, 5, POLICY_HASH, TUTOR_1);

        vm.prank(TUTOR_1);
        uint256 tokenId = sbt.claim(SEASON_2027_S1, PSEUDO_1, 5, proof1);

        require(tokenId == expectedTokenId, "tokenId mismatch");
        require(sbt.ownerOf(tokenId) == TUTOR_1, "ownerOf mismatch");
        require(sbt.balanceOf(TUTOR_1) == 1, "balanceOf mismatch");
        require(sbt.locked(tokenId), "ERC-5192 locked must be true");
        require(!sbt.isRevoked(tokenId), "new badge must not be revoked");
        require(sbt.getApproved(tokenId) == address(0), "getApproved must always be zero");
        require(!sbt.isApprovedForAll(TUTOR_1, ADMIN), "isApprovedForAll must always be false");

        (
            uint16 seasonId,
            uint8 tierCode,
            bytes32 policyHash,
            uint64 claimedAt,
            bool revoked,
            bytes32 reasonHash
        ) = sbt.badgeOf(tokenId);
        require(seasonId == SEASON_2027_S1, "badge seasonId mismatch");
        require(tierCode == 5, "badge tierCode mismatch");
        require(policyHash == POLICY_HASH, "badge policyHash mismatch");
        require(claimedAt == uint64(block.timestamp), "badge claimedAt mismatch");
        require(!revoked, "badge revoked mismatch");
        require(reasonHash == bytes32(0), "badge reasonHash mismatch");

        // Verify PII 0 JSON metadata & Base64 data URI prefix
        string memory json = sbt.tokenMetadataJson(tokenId);
        require(_containsSubstring(json, '"seasonId":20271'), "json missing seasonId");
        require(_containsSubstring(json, '"tierCode":5'), "json missing tierCode");
        require(_containsSubstring(json, '"policyHash":"0x'), "json missing policyHash");
        require(_containsSubstring(json, '"revoked":false'), "json missing revoked");
        require(!_containsSubstring(json, "tutor"), "json must not contain tutorId");
        require(!_containsSubstring(json, "email"), "json must not contain email");
        require(!_containsSubstring(json, "0x0000000000000000000000000000000000001001"), "json must not contain wallet");

        string memory uri = sbt.tokenURI(tokenId);
        require(_containsSubstring(uri, "data:application/json;base64,"), "tokenURI must be base64 data URI");
    }

    function test_RevertWhenLockedOrOwnerOfNonExistentToken() public {
        uint256 missingId = 999999;
        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.TokenDoesNotExist.selector, missingId));
        sbt.locked(missingId);

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.TokenDoesNotExist.selector, missingId));
        sbt.ownerOf(missingId);

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.TokenDoesNotExist.selector, missingId));
        sbt.tokenURI(missingId);
    }

    function test_RevertWhenDuplicateClaimSameSeason() public {
        vm.prank(TUTOR_1);
        uint256 tokenId = sbt.claim(SEASON_2027_S1, PSEUDO_1, 5, proof1);

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.AlreadyClaimed.selector, tokenId));
        vm.prank(TUTOR_1);
        sbt.claim(SEASON_2027_S1, PSEUDO_1, 5, proof1);

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.AlreadyClaimed.selector, tokenId));
        vm.prank(ATTACKER);
        sbt.claim(SEASON_2027_S1, PSEUDO_1, 5, proof1);
    }

    function test_RevertWhenProofInvalidOrTierForgedOrUnanchored() public {
        // Forged tierCode (real is 5, claiming 4)
        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.InvalidMerkleProof.selector));
        vm.prank(TUTOR_1);
        sbt.claim(SEASON_2027_S1, PSEUDO_1, 4, proof1);

        // Tampered proof sibling
        bytes32[] memory badProof = new bytes32[](proof1.length);
        for (uint256 i = 0; i < proof1.length; i++) {
            badProof[i] = proof1[i];
        }
        badProof[0] = keccak256("tampered-sibling");
        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.InvalidMerkleProof.selector));
        vm.prank(TUTOR_1);
        sbt.claim(SEASON_2027_S1, PSEUDO_1, 5, badProof);

        // Unanchored season
        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.SeasonNotAnchored.selector, 20282));
        vm.prank(TUTOR_1);
        sbt.claim(20282, PSEUDO_1, 5, proof1);

        // Out-of-range tierCode
        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.InvalidTierCode.selector, 0));
        vm.prank(TUTOR_1);
        sbt.claim(SEASON_2027_S1, PSEUDO_1, 0, proof1);

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.InvalidTierCode.selector, 6));
        vm.prank(TUTOR_1);
        sbt.claim(SEASON_2027_S1, PSEUDO_1, 6, proof1);
    }

    function test_RevertOnAllTransferAndApprovalFunctions() public {
        vm.prank(TUTOR_1);
        uint256 tokenId = sbt.claim(SEASON_2027_S1, PSEUDO_1, 5, proof1);

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.SoulboundNonTransferable.selector));
        vm.prank(TUTOR_1);
        sbt.transferFrom(TUTOR_1, TUTOR_2, tokenId);

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.SoulboundNonTransferable.selector));
        vm.prank(TUTOR_1);
        sbt.safeTransferFrom(TUTOR_1, TUTOR_2, tokenId);

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.SoulboundNonTransferable.selector));
        vm.prank(TUTOR_1);
        sbt.safeTransferFrom(TUTOR_1, TUTOR_2, tokenId, hex"1234");

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.SoulboundNonTransferable.selector));
        vm.prank(TUTOR_1);
        sbt.approve(TUTOR_2, tokenId);

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.SoulboundNonTransferable.selector));
        vm.prank(TUTOR_1);
        sbt.setApprovalForAll(TUTOR_2, true);
    }

    function test_RevokeAuthorizedUnauthorizedAndBlocksReclaim() public {
        vm.prank(TUTOR_1);
        uint256 tokenId = sbt.claim(SEASON_2027_S1, PSEUDO_1, 5, proof1);

        bytes32 reasonHash = keccak256("abuse-confirmed-case-2027-001");
        bytes32 revokerRole = sbt.REVOKER_ROLE();

        // Unauthorized attacker cannot revoke
        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.Unauthorized.selector, revokerRole, ATTACKER));
        vm.prank(ATTACKER);
        sbt.revoke(tokenId, reasonHash);

        // Even SEASON_ADMIN without REVOKER_ROLE cannot revoke
        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.Unauthorized.selector, revokerRole, ADMIN));
        vm.prank(ADMIN);
        sbt.revoke(tokenId, reasonHash);

        // Authorized REVOKER succeeds
        vm.expectEmit(true, true, true, true);
        emit SeasonBadgeRevoked(tokenId, reasonHash, REVOKER);
        vm.prank(REVOKER);
        sbt.revoke(tokenId, reasonHash);

        require(sbt.isRevoked(tokenId), "token should be revoked");
        string memory json = sbt.tokenMetadataJson(tokenId);
        require(_containsSubstring(json, '"revoked":true'), "revoked json must reflect true");

        // Double revoke reverts
        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.TokenRevoked.selector, tokenId));
        vm.prank(REVOKER);
        sbt.revoke(tokenId, reasonHash);

        // Reclaim after revoke is permanently blocked
        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.TokenRevoked.selector, tokenId));
        vm.prank(TUTOR_1);
        sbt.claim(SEASON_2027_S1, PSEUDO_1, 5, proof1);
    }

    function test_PauseBlocksClaimAndUnpauseRestores() public {
        vm.prank(ADMIN);
        sbt.pause();
        require(sbt.paused(), "should be paused");

        vm.expectRevert(abi.encodeWithSelector(SeasonSbt.ContractPaused.selector));
        vm.prank(TUTOR_2);
        sbt.claim(SEASON_2027_S1, PSEUDO_2, 3, proof2);

        vm.prank(ADMIN);
        sbt.unpause();
        require(!sbt.paused(), "should be unpaused");

        vm.prank(TUTOR_2);
        uint256 tokenId = sbt.claim(SEASON_2027_S1, PSEUDO_2, 3, proof2);
        require(sbt.ownerOf(tokenId) == TUTOR_2, "claim after unpause must succeed");
    }

    function test_RejectsEthTransfers() public {
        vm.deal(ADMIN, 1 ether);
        vm.prank(ADMIN);
        (bool ok, ) = address(sbt).call{value: 0.1 ether}("");
        require(!ok, "contract must reject ETH");
        require(address(sbt).balance == 0, "balance must remain 0");
    }

    function test_DeployScriptRevertsOnBaseMainnet() public {
        DeploySeasonSbt deployer = new DeploySeasonSbt();
        vm.chainId(8453);
        vm.expectRevert(abi.encodeWithSelector(DeploySeasonSbt.MainnetDeploymentForbidden.selector));
        deployer.run();
    }

    function test_DeployScriptRevertsOnUnknownChain() public {
        DeploySeasonSbt deployer = new DeploySeasonSbt();
        vm.chainId(1);
        vm.expectRevert(abi.encodeWithSelector(DeploySeasonSbt.UnsupportedChainId.selector, 1));
        deployer.run();
    }

    function testFuzz_TokenIdDeterminismAndCollisionResistance(
        uint16 seasonA,
        uint16 seasonB,
        bytes32 pseudoA,
        bytes32 pseudoB
    ) public view {
        uint256 id1 = sbt.computeTokenId(seasonA, pseudoA);
        uint256 id2 = sbt.computeTokenId(seasonA, pseudoA);
        require(id1 == id2, "computeTokenId must be deterministic");

        if (seasonA != seasonB || pseudoA != pseudoB) {
            uint256 idOther = sbt.computeTokenId(seasonB, pseudoB);
            require(id1 != idOther, "distinct (seasonId, pseudoId) must produce distinct tokenId");
        }
    }

    function testFuzz_ForgedProofAlwaysFails(
        uint16 seasonId,
        bytes32 pseudoA,
        bytes32 pseudoB,
        bytes32 forgedPseudo,
        uint8 rawTierA,
        uint8 rawTierB,
        bytes32 policyHash
    ) public {
        vm.assume(seasonId != 0);
        vm.assume(pseudoA != bytes32(0) && pseudoB != bytes32(0) && forgedPseudo != bytes32(0));
        vm.assume(forgedPseudo != pseudoA && forgedPseudo != pseudoB);
        vm.assume(policyHash != bytes32(0));

        uint8 tierA = (rawTierA % 5) + 1;
        uint8 tierB = (rawTierB % 5) + 1;

        bytes32 lA = sbt.computeLeaf(seasonId, pseudoA, tierA);
        bytes32 lB = sbt.computeLeaf(seasonId, pseudoB, tierB);
        bytes32 root = _hashSortedPair(lA, lB);
        vm.assume(root != bytes32(0));

        anchor.setAnchor(seasonId, root, policyHash, 2);

        bytes32[] memory proof = new bytes32[](1);
        proof[0] = lB;
        require(sbt.verifyProof(seasonId, pseudoA, tierA, proof), "valid proof must pass");
        require(!sbt.verifyProof(seasonId, forgedPseudo, tierA, proof), "forged proof must fail");
    }
}
