import { Injectable, Optional } from "@nestjs/common";
import { encodeAbiParameters, encodeFunctionData, keccak256, parseAbiParameters, toBytes } from "viem";
import { DomainError } from "../../../common/errors";
import {
  BASE_MAINNET_CHAIN_ID,
  BASE_SEPOLIA_CHAIN_ID,
} from "../../../common/ports/merkle-anchor.port";
import type { SbtClaimIntent, SbtIssuerPort } from "../../../common/ports/sbt-issuer.port";
import {
  SEASON_BADGE_ACTIVATION_MIN_TUTORS,
  SEASON_BADGE_TIER_META,
} from "../../../common/ports/season-badge.types";
import type { ComputedSeasonSnapshotBundle } from "../ledger/badge-ledger.types";
import { verifySortedMerkleProof } from "../merkle/season-merkle";
import { SEASON_SBT_ABI } from "./season-sbt.abi";

export const LOCAL_ANVIL_CHAIN_ID = 31337 as const;
export type AllowedSbtChainId = typeof LOCAL_ANVIL_CHAIN_ID | typeof BASE_SEPOLIA_CHAIN_ID;
export type SbtIssuerMode = "off" | "dry-run" | "anvil" | "base-sepolia";

export const DRY_RUN_SBT_CONTRACT =
  "0x0000000000000000000000000000000000005192" as `0x${string}`;

const HEX_ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/;
const HEX_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;
const TOKEN_ID_ABI_PARAMS = parseAbiParameters("uint16, bytes32");

export interface SeasonSnapshotReader {
  getAdminSnapshotDetail(seasonId: string): ComputedSeasonSnapshotBundle;
}

export interface SbtClaimSubmitRequest {
  chainId: AllowedSbtChainId;
  contractAddress: `0x${string}`;
  calldata: `0x${string}`;
  tokenId: string;
  intent: SbtClaimIntent;
}

/**
 * 외부 주입 전송 콜백 (B5 경계 규칙 준수: sbt/** 내부에서 네트워크/HTTP 직접 호출 금지).
 * 실제 제출은 상위 구성층에서 ERC-4337 Paymaster/테스트넷 RPC 클라이언트를 주입해 수행한다.
 */
export type SbtClaimTransport = (
  request: SbtClaimSubmitRequest,
) => Promise<{ txHash: `0x${string}` }>;

export interface Erc5192SbtIssuerOptions {
  mode?: SbtIssuerMode;
  chainId?: number;
  contractAddress?: `0x${string}` | null;
  transport?: SbtClaimTransport;
  badgeLedger?: SeasonSnapshotReader;
}

export function assertAllowedSbtChainId(chainId: number): asserts chainId is AllowedSbtChainId {
  if (!Number.isInteger(chainId)) {
    throw new DomainError("VALIDATION_ERROR", `유효하지 않은 chainId입니다: ${String(chainId)}`);
  }
  if (chainId === BASE_MAINNET_CHAIN_ID) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Base 메인넷(chainId=8453)은 정책상 즉시 거부됩니다. 로컬 Anvil(31337) 또는 Base Sepolia(84532)만 허용됩니다.",
    );
  }
  if (chainId !== LOCAL_ANVIL_CHAIN_ID && chainId !== BASE_SEPOLIA_CHAIN_ID) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `지원하지 않는 chainId(${chainId})입니다. Anvil(${LOCAL_ANVIL_CHAIN_ID}) 또는 Base Sepolia(${BASE_SEPOLIA_CHAIN_ID})만 허용됩니다.`,
    );
  }
}

export function resolveSbtModeFromEnv(override?: SbtIssuerMode): SbtIssuerMode {
  const raw = override ?? process.env.SEASON_SBT_MODE?.trim() ?? "off";
  if (raw === "off" || raw === "dry-run" || raw === "anvil" || raw === "base-sepolia") {
    return raw;
  }
  throw new DomainError(
    "VALIDATION_ERROR",
    `유효하지 않은 SEASON_SBT_MODE(${raw})입니다. off | dry-run | anvil | base-sepolia 중 하나여야 합니다.`,
  );
}

/**
 * SeasonSbt.sol의 computeTokenId(uint16 seasonId, bytes32 tutorPseudoId)와 100% 동일한 결정론적 토큰 ID.
 * uint256(keccak256(abi.encode(seasonIdOnChain, tutorPseudoId)))를 10진 문자열로 반환한다.
 */
export function computeSbtTokenId(seasonIdOnChain: number, tutorPseudoId: `0x${string}`): string {
  if (!Number.isInteger(seasonIdOnChain) || seasonIdOnChain < 1 || seasonIdOnChain > 65535) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `seasonIdOnChain은 uint16(1..65535) 범위여야 합니다: ${seasonIdOnChain}`,
    );
  }
  if (!HEX_HASH_REGEX.test(tutorPseudoId)) {
    throw new DomainError("VALIDATION_ERROR", "tutorPseudoId는 32바이트 0x hex여야 합니다.");
  }
  const digest = keccak256(
    encodeAbiParameters(TOKEN_ID_ABI_PARAMS, [seasonIdOnChain, tutorPseudoId]),
  );
  return BigInt(digest).toString(10);
}

/**
 * SeasonSbt.claim(uint16, bytes32, uint8, bytes32[]) ABI calldata 인코딩.
 */
export function encodeSbtClaimCalldata(intent: SbtClaimIntent): `0x${string}` {
  if (
    !Number.isInteger(intent.seasonIdOnChain) ||
    intent.seasonIdOnChain < 1 ||
    intent.seasonIdOnChain > 65535
  ) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `seasonIdOnChain은 uint16(1..65535) 범위여야 합니다: ${intent.seasonIdOnChain}`,
    );
  }
  if (!HEX_HASH_REGEX.test(intent.tutorPseudoId)) {
    throw new DomainError("VALIDATION_ERROR", "tutorPseudoId는 32바이트 0x hex여야 합니다.");
  }
  const tierMeta = SEASON_BADGE_TIER_META[intent.tierCode];
  if (!tierMeta) {
    throw new DomainError("VALIDATION_ERROR", `유효하지 않은 tierCode입니다: ${String(intent.tierCode)}`);
  }
  if (!Array.isArray(intent.merkleProof)) {
    throw new DomainError("VALIDATION_ERROR", "merkleProof는 배열이어야 합니다.");
  }
  for (const node of intent.merkleProof) {
    if (!HEX_HASH_REGEX.test(node)) {
      throw new DomainError("VALIDATION_ERROR", "merkleProof의 모든 원소는 32바이트 0x hex여야 합니다.");
    }
  }

  return encodeFunctionData({
    abi: SEASON_SBT_ABI,
    functionName: "claim",
    args: [
      intent.seasonIdOnChain,
      intent.tutorPseudoId,
      tierMeta.onChainTierCode,
      intent.merkleProof,
    ],
  });
}

function resolveDefaultChainIdForMode(mode: SbtIssuerMode): AllowedSbtChainId {
  return mode === "anvil" ? LOCAL_ANVIL_CHAIN_ID : BASE_SEPOLIA_CHAIN_ID;
}

/**
 * ERC-5192 SeasonSbt용 SbtIssuerPort 구현체.
 * - off (기본): available=false, 호출 시 DomainError("CONDITION_NOT_MET")
 * - dry-run: available=true, 네트워크 호출 0, tokenId·calldata·결정론적 txHash 반환
 * - anvil(31337) / base-sepolia(84532): contractAddress + 외부 주입 transport가 모두 있을 때만 available=true
 * - Base 메인넷(8453): 생성자·환경변수·메서드 어느 경로에서도 즉시 DomainError("VALIDATION_ERROR")로 차단
 */
@Injectable()
export class Erc5192SbtIssuer implements SbtIssuerPort {
  public readonly mode: SbtIssuerMode;
  public readonly chainId: AllowedSbtChainId;
  public readonly contractAddress: `0x${string}` | null;
  public readonly available: boolean;

  private readonly transport?: SbtClaimTransport;
  private readonly badgeLedger?: SeasonSnapshotReader;

  constructor(@Optional() options?: Erc5192SbtIssuerOptions) {
    this.mode = resolveSbtModeFromEnv(options?.mode);

    const envChainIdRaw = process.env.SEASON_SBT_CHAIN_ID?.trim();
    const rawChainId =
      options?.chainId !== undefined
        ? options.chainId
        : envChainIdRaw
          ? Number(envChainIdRaw)
          : resolveDefaultChainIdForMode(this.mode);

    assertAllowedSbtChainId(rawChainId);

    if (this.mode === "anvil" && rawChainId !== LOCAL_ANVIL_CHAIN_ID) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `anvil 모드에서는 chainId=${LOCAL_ANVIL_CHAIN_ID}만 허용됩니다(입력: ${rawChainId}).`,
      );
    }
    if (this.mode === "base-sepolia" && rawChainId !== BASE_SEPOLIA_CHAIN_ID) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `base-sepolia 모드에서는 chainId=${BASE_SEPOLIA_CHAIN_ID}만 허용됩니다(입력: ${rawChainId}).`,
      );
    }

    this.chainId = rawChainId;
    this.transport = options?.transport;
    this.badgeLedger = options?.badgeLedger;

    const rawContract =
      options?.contractAddress !== undefined
        ? options.contractAddress
        : process.env.SEASON_SBT_CONTRACT_ADDRESS?.trim() || null;

    if (rawContract !== null) {
      if (!HEX_ADDRESS_REGEX.test(rawContract)) {
        throw new DomainError(
          "VALIDATION_ERROR",
          `유효하지 않은 SeasonSbt 컨트랙트 주소입니다: ${rawContract}`,
        );
      }
      this.contractAddress = rawContract as `0x${string}`;
    } else if (this.mode === "dry-run") {
      this.contractAddress = DRY_RUN_SBT_CONTRACT;
    } else {
      this.contractAddress = null;
    }

    if (this.mode === "off") {
      this.available = false;
    } else if (this.mode === "dry-run") {
      this.available = true;
    } else {
      this.available = Boolean(this.contractAddress && this.transport);
    }
  }

  buildClaimCall(intent: SbtClaimIntent): {
    chainId: AllowedSbtChainId;
    contractAddress: `0x${string}` | null;
    calldata: `0x${string}`;
    tokenId: string;
  } {
    assertAllowedSbtChainId(this.chainId);
    const tokenId = computeSbtTokenId(intent.seasonIdOnChain, intent.tutorPseudoId);
    const calldata = encodeSbtClaimCalldata(intent);
    return {
      chainId: this.chainId,
      contractAddress: this.contractAddress,
      calldata,
      tokenId,
    };
  }

  async prepareClaim(tutorId: string, seasonId: string): Promise<SbtClaimIntent> {
    assertAllowedSbtChainId(this.chainId);

    if (!this.available) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        `SEASON_SBT_MODE=${this.mode} 상태에서는 배지 클레임을 준비할 수 없습니다.`,
      );
    }

    const trimmedTutorId = tutorId?.trim();
    const trimmedSeasonId = seasonId?.trim();
    if (!trimmedTutorId || !trimmedSeasonId) {
      throw new DomainError("VALIDATION_ERROR", "tutorId와 seasonId는 필수입니다.");
    }

    if (!this.badgeLedger) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "시즌 스냅샷 조회기가 연결되지 않아 클레임 의도를 생성할 수 없습니다.",
      );
    }

    const bundle = this.badgeLedger.getAdminSnapshotDetail(trimmedSeasonId);
    const { snapshot } = bundle;

    if (
      snapshot.rehearsal ||
      snapshot.activityTutorCount < SEASON_BADGE_ACTIVATION_MIN_TUTORS
    ) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        `${trimmedSeasonId} 시즌은 shadow/리허설 상태이므로 배지를 클레임할 수 없습니다.`,
      );
    }

    if (this.mode !== "dry-run" && snapshot.status !== "anchored") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        `${trimmedSeasonId} 시즌이 아직 온체인에 앵커링되지 않았습니다.`,
      );
    }

    const award = bundle.awards.find((entry) => entry.tutorId === trimmedTutorId);
    if (!award) {
      throw new DomainError(
        "NOT_FOUND",
        `${trimmedSeasonId} 시즌에서 해당 교육자의 적격 배지 기록을 찾을 수 없습니다.`,
      );
    }

    const proofValid = verifySortedMerkleProof(
      award.leaf,
      award.merkleProof,
      snapshot.merkleRoot as `0x${string}`,
    );
    if (!proofValid) {
      throw new DomainError("CONDITION_NOT_MET", "스냅샷 머클 증명 무결성 검증에 실패했습니다.");
    }

    return {
      seasonId: snapshot.seasonId,
      seasonIdOnChain: bundle.seasonIdOnChain,
      tutorPseudoId: award.tutorPseudoId,
      tierCode: award.tierCode,
      merkleProof: [...award.merkleProof],
    };
  }

  async submitClaim(intent: SbtClaimIntent): Promise<{ txHash: `0x${string}`; tokenId: string }> {
    assertAllowedSbtChainId(this.chainId);

    if (!this.available) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        `SEASON_SBT_MODE=${this.mode} 상태에서는 배지 클레임을 제출할 수 없습니다.`,
      );
    }

    const { calldata, tokenId } = this.buildClaimCall(intent);

    if (this.mode === "dry-run") {
      const txHash = keccak256(
        toBytes(
          `cmt-dry-run-sbt-claim-v1|${this.chainId}|${this.contractAddress}|${intent.seasonIdOnChain}|${intent.tutorPseudoId}|${intent.tierCode}|${calldata}`,
        ),
      );
      return { txHash, tokenId };
    }

    if (!this.contractAddress || !this.transport) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "컨트랙트 주소와 외부 전송 transport가 모두 설정되어야 제출할 수 있습니다.",
      );
    }

    const submitted = await this.transport({
      chainId: this.chainId,
      contractAddress: this.contractAddress,
      calldata,
      tokenId,
      intent,
    });

    if (!submitted?.txHash || !HEX_HASH_REGEX.test(submitted.txHash)) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "외부 전송 transport가 유효한 32바이트 txHash를 반환하지 않았습니다.",
      );
    }

    return {
      txHash: submitted.txHash,
      tokenId,
    };
  }
}

/**
 * DisabledSbtIssuer와 교체 가능한 팩토리 함수.
 * 기본값은 SEASON_SBT_MODE=off(available=false)로 안전하게 비활성화된다.
 */
export function createSbtIssuer(options?: Erc5192SbtIssuerOptions): SbtIssuerPort {
  return new Erc5192SbtIssuer(options);
}
