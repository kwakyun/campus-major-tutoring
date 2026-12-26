import { concatHex, encodeAbiParameters, keccak256, parseAbiParameters, toBytes } from "viem";
import { DomainError } from "../../../common/errors";
import {
  SEASON_BADGE_TIER_META,
  type SeasonBadgeTierCode,
} from "../../../common/ports/season-badge.types";

export const EMPTY_MERKLE_ROOT =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

const LEAF_ABI_PARAMS = parseAbiParameters("uint16, bytes32, uint8");
const TEST_ONLY_PSEUDO_PEPPER = "cmt-test-only-season-pseudo-pepper-never-use-in-prod";

export function resolveSeasonPseudoPepper(overridePepper?: string): string {
  const value = overridePepper?.trim() || process.env.SEASON_PSEUDO_PEPPER?.trim();
  if (value) {
    return value;
  }
  if (process.env.APP_ENV === "production") {
    throw new DomainError(
      "CONDITION_NOT_MET",
      "production 환경에서는 SEASON_PSEUDO_PEPPER 환경변수가 필수입니다.",
    );
  }
  return TEST_ONLY_PSEUDO_PEPPER;
}

/**
 * PII 0 가명 ID:
 * tutorPseudoId = keccak256(utf8("cmt-season-v1|" + SEASON_PSEUDO_PEPPER + "|" + seasonId + "|" + tutorId))
 */
export function computeTutorPseudoId(params: {
  seasonId: string;
  tutorId: string;
  pepper?: string;
}): `0x${string}` {
  const pepper = resolveSeasonPseudoPepper(params.pepper);
  const preimage = `cmt-season-v1|${pepper}|${params.seasonId}|${params.tutorId}`;
  return keccak256(toBytes(preimage));
}

/**
 * 온체인 호환 머클 리프:
 * leaf = keccak256(abi.encode(uint16 seasonIdOnChain, bytes32 tutorPseudoId, uint8 tierCode))
 */
export function computeSeasonBadgeLeaf(params: {
  seasonIdOnChain: number;
  tutorPseudoId: `0x${string}`;
  tierCode: SeasonBadgeTierCode | (1 | 2 | 3 | 4 | 5);
}): `0x${string}` {
  const onChainTierCode =
    typeof params.tierCode === "number"
      ? params.tierCode
      : SEASON_BADGE_TIER_META[params.tierCode].onChainTierCode;

  if (!Number.isInteger(params.seasonIdOnChain) || params.seasonIdOnChain < 1 || params.seasonIdOnChain > 65535) {
    throw new DomainError("VALIDATION_ERROR", `유효하지 않은 uint16 seasonIdOnChain: ${params.seasonIdOnChain}`);
  }
  if (!Number.isInteger(onChainTierCode) || onChainTierCode < 1 || onChainTierCode > 5) {
    throw new DomainError("VALIDATION_ERROR", `유효하지 않은 onChainTierCode: ${onChainTierCode}`);
  }

  return keccak256(
    encodeAbiParameters(LEAF_ABI_PARAMS, [
      params.seasonIdOnChain,
      params.tutorPseudoId,
      onChainTierCode,
    ]),
  );
}

/**
 * Sorted-pair keccak256 (OpenZeppelin / SeasonAnchor.sol 호환).
 */
export function hashSortedPair(a: `0x${string}`, b: `0x${string}`): `0x${string}` {
  return BigInt(a) <= BigInt(b)
    ? keccak256(concatHex([a, b]))
    : keccak256(concatHex([b, a]));
}

export interface BuiltMerkleTree {
  root: `0x${string}`;
  leaves: `0x${string}`[];
  proofsByLeaf: Record<string, `0x${string}`[]>;
}

/**
 * Sorted-pair keccak 머클 트리 생성.
 * 리프를 오름차순 정렬하여 입력 순서와 무관한 결정론적 루트를 생성한다.
 * 홀수 노드는 중복 해싱 없이 상위 레벨로 승격하며 verifySortedMerkleProof 및 SeasonAnchor.sol과 1:1 호환된다.
 */
export function buildSortedMerkleTree(inputLeaves: readonly `0x${string}`[]): BuiltMerkleTree {
  if (inputLeaves.length === 0) {
    return {
      root: EMPTY_MERKLE_ROOT,
      leaves: [],
      proofsByLeaf: {},
    };
  }

  const leaves = [...inputLeaves]
    .map((leaf) => leaf.toLowerCase() as `0x${string}`)
    .sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0));

  const layers: `0x${string}`[][] = [leaves];
  let current = leaves;

  while (current.length > 1) {
    const next: `0x${string}`[] = [];
    for (let i = 0; i < current.length; i += 2) {
      if (i + 1 < current.length) {
        next.push(hashSortedPair(current[i], current[i + 1]));
      } else {
        next.push(current[i]);
      }
    }
    layers.push(next);
    current = next;
  }

  const root = layers[layers.length - 1][0];
  const proofsByLeaf: Record<string, `0x${string}`[]> = {};

  for (let leafIndex = 0; leafIndex < leaves.length; leafIndex += 1) {
    const proof: `0x${string}`[] = [];
    let idx = leafIndex;
    for (let level = 0; level < layers.length - 1; level += 1) {
      const layer = layers[level];
      const isRight = idx % 2 === 1;
      const siblingIdx = isRight ? idx - 1 : idx + 1;
      if (siblingIdx < layer.length) {
        proof.push(layer[siblingIdx]);
      }
      idx = Math.floor(idx / 2);
    }
    proofsByLeaf[leaves[leafIndex]] = proof;
  }

  return {
    root,
    leaves,
    proofsByLeaf,
  };
}

/**
 * Sorted-pair keccak Merkle proof 검증.
 */
export function verifySortedMerkleProof(
  leaf: `0x${string}`,
  proof: readonly `0x${string}`[],
  root: `0x${string}`,
): boolean {
  if (root.toLowerCase() === EMPTY_MERKLE_ROOT) {
    return false;
  }
  let computed = leaf.toLowerCase() as `0x${string}`;
  for (const sibling of proof) {
    computed = hashSortedPair(computed, sibling.toLowerCase() as `0x${string}`);
  }
  return computed.toLowerCase() === root.toLowerCase();
}
