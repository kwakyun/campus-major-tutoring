import { parseAbi } from "viem";

/**
 * contracts/season-sbt/src/SeasonSbt.sol과 1:1 일치하는 ABI.
 */
export const SEASON_SBT_ABI = parseAbi([
  "function claim(uint16 seasonId, bytes32 tutorPseudoId, uint8 tierCode, bytes32[] calldata proof) external returns (uint256 tokenId)",
  "function verifyProof(uint16 seasonId, bytes32 tutorPseudoId, uint8 tierCode, bytes32[] calldata proof) external view returns (bool)",
  "function locked(uint256 tokenId) external view returns (bool)",
  "function isRevoked(uint256 tokenId) external view returns (bool)",
  "function computeTokenId(uint16 seasonId, bytes32 tutorPseudoId) external pure returns (uint256)",
  "function tokenURI(uint256 tokenId) external view returns (string memory)",
  "function tokenMetadataJson(uint256 tokenId) external view returns (string memory)",
  "function supportsInterface(bytes4 interfaceId) external pure returns (bool)",
  "event Locked(uint256 tokenId)",
  "event SeasonBadgeClaimed(uint256 indexed tokenId, uint16 indexed seasonId, uint8 tierCode, bytes32 policyHash, address indexed recipient)",
  "event SeasonBadgeRevoked(uint256 indexed tokenId, bytes32 indexed reasonHash, address indexed revoker)",
]);
