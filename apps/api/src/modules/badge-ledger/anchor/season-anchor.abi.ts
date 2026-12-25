import { parseAbi } from "viem";

/**
 * contracts/season-anchor/src/SeasonAnchor.sol과 1:1 일치하는 ABI.
 */
export const SEASON_ANCHOR_ABI = parseAbi([
  "function commitSeason(uint16 seasonId, bytes32 merkleRoot, bytes32 policyHash, uint32 totalEligible) external",
  "function verifyProof(uint16 seasonId, bytes32 leaf, bytes32[] calldata proof) external view returns (bool)",
  "function anchored(uint16 seasonId) external view returns (bytes32 merkleRoot, bytes32 policyHash, uint32 totalEligible, uint64 anchoredAt)",
  "function isAnchored(uint16 seasonId) external view returns (bool)",
  "function computeLeaf(uint16 seasonId, bytes32 tutorPseudoId, uint8 tierCode) external pure returns (bytes32)",
  "event SeasonAnchored(uint16 indexed seasonId, bytes32 indexed merkleRoot, bytes32 indexed policyHash, uint32 totalEligible, uint64 anchoredAt, address committer)",
]);
