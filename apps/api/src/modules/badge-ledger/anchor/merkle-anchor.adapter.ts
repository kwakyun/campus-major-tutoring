import { Injectable } from "@nestjs/common";
import { decodeFunctionResult, encodeFunctionData, keccak256, toBytes } from "viem";
import { DomainError } from "../../../common/errors";
import {
  type AnchorMode,
  type AnchorPayload,
  type AnchorPayloadInput,
  type AnchorReceipt,
  BASE_MAINNET_CHAIN_ID,
  BASE_SEPOLIA_CHAIN_ID,
  type MerkleAnchorPort,
} from "../../../common/ports/merkle-anchor.port";
import { verifySortedMerkleProof } from "../merkle/season-merkle";
import { SEASON_ANCHOR_ABI } from "./season-anchor.abi";

const HEX_ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/;
const HEX_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;
export const DRY_RUN_PLACEHOLDER_CONTRACT =
  "0x0000000000000000000000000000000000084532" as `0x${string}`;
export const BASE_SEPOLIA_EXPLORER_TX_BASE = "https://sepolia.basescan.org/tx/";

export interface MerkleAnchorAdapterOptions {
  mode?: AnchorMode;
  contractAddress?: `0x${string}` | null;
  rpcUrl?: string | null;
}

export function assertAllowedAnchorChainId(chainId: number): asserts chainId is typeof BASE_SEPOLIA_CHAIN_ID {
  if (chainId === BASE_MAINNET_CHAIN_ID) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Base 메인넷(chainId=8453)은 정책상 즉시 거부됩니다. Base Sepolia(84532)만 허용됩니다.",
    );
  }
  if (chainId !== BASE_SEPOLIA_CHAIN_ID) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `지원하지 않는 chainId(${chainId})입니다. Base Sepolia(${BASE_SEPOLIA_CHAIN_ID})만 허용됩니다.`,
    );
  }
}

export function resolveAnchorModeFromEnv(override?: AnchorMode): AnchorMode {
  const raw = override ?? process.env.SEASON_ANCHOR_MODE?.trim() ?? "off";
  if (raw === "off" || raw === "dry-run" || raw === "base-sepolia") {
    return raw;
  }
  throw new DomainError(
    "VALIDATION_ERROR",
    `유효하지 않은 SEASON_ANCHOR_MODE(${raw})입니다. off | dry-run | base-sepolia 중 하나여야 합니다.`,
  );
}

export function encodeCommitSeasonCalldata(input: AnchorPayloadInput): `0x${string}` {
  if (
    !Number.isInteger(input.seasonIdOnChain) ||
    input.seasonIdOnChain < 1 ||
    input.seasonIdOnChain > 65535
  ) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `seasonIdOnChain은 uint16(1..65535) 범위여야 합니다: ${input.seasonIdOnChain}`,
    );
  }
  if (!HEX_HASH_REGEX.test(input.merkleRoot) || !HEX_HASH_REGEX.test(input.policyHash)) {
    throw new DomainError("VALIDATION_ERROR", "merkleRoot와 policyHash는 32바이트 0x hex여야 합니다.");
  }
  if (!Number.isInteger(input.totalEligible) || input.totalEligible < 0 || input.totalEligible > 0xffffffff) {
    throw new DomainError("VALIDATION_ERROR", `totalEligible은 uint32 범위여야 합니다: ${input.totalEligible}`);
  }

  return encodeFunctionData({
    abi: SEASON_ANCHOR_ABI,
    functionName: "commitSeason",
    args: [input.seasonIdOnChain, input.merkleRoot, input.policyHash, input.totalEligible],
  });
}

/**
 * MerkleAnchorPort 3모드 어댑터:
 * - off (기본): buildPayload 가능, anchor() 호출 시 DomainError throw (네트워크 0)
 * - dry-run: calldata 계산 및 결정론적 가짜 영수증 반환 (네트워크 0)
 * - base-sepolia: chainId 84532 전용. 에이전트 자동 전송 금지, 사람이 수동 전송 후 영수증 검증·기록
 */
@Injectable()
export class SeasonMerkleAnchorAdapter implements MerkleAnchorPort {
  public readonly mode: AnchorMode;
  private readonly contractAddress: `0x${string}` | null;
  private readonly rpcUrl: string | null;

  constructor(options?: MerkleAnchorAdapterOptions) {
    const envChainId = process.env.SEASON_ANCHOR_CHAIN_ID?.trim();
    if (envChainId) {
      assertAllowedAnchorChainId(Number(envChainId));
    }

    this.mode = resolveAnchorModeFromEnv(options?.mode);

    const rawContract =
      options?.contractAddress !== undefined
        ? options.contractAddress
        : (process.env.SEASON_ANCHOR_CONTRACT_ADDRESS?.trim() || null);

    if (rawContract !== null) {
      if (!HEX_ADDRESS_REGEX.test(rawContract)) {
        throw new DomainError("VALIDATION_ERROR", `유효하지 않은 앵커 컨트랙트 주소입니다: ${rawContract}`);
      }
      this.contractAddress = rawContract as `0x${string}`;
    } else if (this.mode === "dry-run") {
      this.contractAddress = DRY_RUN_PLACEHOLDER_CONTRACT;
    } else {
      this.contractAddress = null;
    }

    this.rpcUrl =
      options?.rpcUrl !== undefined
        ? options.rpcUrl
        : (process.env.SEASON_ANCHOR_RPC_URL?.trim() || null);
  }

  buildPayload(input: AnchorPayloadInput): AnchorPayload {
    const calldata = this.contractAddress ? encodeCommitSeasonCalldata(input) : null;
    return {
      ...input,
      chainId: BASE_SEPOLIA_CHAIN_ID,
      contractAddress: this.contractAddress,
      functionName: "commitSeason",
      calldata,
    };
  }

  async anchor(payload: AnchorPayload): Promise<AnchorReceipt> {
    assertAllowedAnchorChainId(payload.chainId);

    if (this.mode === "off") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "SEASON_ANCHOR_MODE=off 상태에서는 온체인 앵커를 실행할 수 없습니다.",
      );
    }

    if (this.mode === "dry-run") {
      const calldata = payload.calldata ?? encodeCommitSeasonCalldata(payload);
      const txHash = keccak256(
        toBytes(
          `cmt-dry-run-anchor-v1|${payload.chainId}|${payload.seasonIdOnChain}|${payload.merkleRoot}|${payload.policyHash}|${payload.totalEligible}|${calldata}`,
        ),
      );
      return {
        txHash,
        chainId: BASE_SEPOLIA_CHAIN_ID,
        blockNumber: null,
        explorerUrl: `${BASE_SEPOLIA_EXPLORER_TX_BASE}${txHash}`,
        anchoredAt: new Date().toISOString(),
      };
    }

    // base-sepolia 모드: 에이전트 자동 서명/전송 금지 — 사람이 runbook의 cast send / forge script로 전송 후 영수증을 API로 기록한다.
    throw new DomainError(
      "CONDITION_NOT_MET",
      "base-sepolia 실제 트랜잭션 전송은 자동화되지 않습니다. docs/operations/season-anchor-runbook.md 절차로 사람이 서명 전송한 뒤 POST /admin/seasons/{seasonId}/anchor에 txHash를 기록하세요.",
    );
  }

  verifyProof(leaf: `0x${string}`, proof: `0x${string}`[], root: `0x${string}`): boolean {
    return verifySortedMerkleProof(leaf, proof, root);
  }

  async verifyReceipt(receipt: AnchorReceipt, payload: AnchorPayload): Promise<boolean> {
    if (receipt.chainId !== BASE_SEPOLIA_CHAIN_ID || payload.chainId !== BASE_SEPOLIA_CHAIN_ID) {
      return false;
    }
    if (!HEX_HASH_REGEX.test(receipt.txHash)) {
      return false;
    }
    if (!receipt.anchoredAt || Number.isNaN(Date.parse(receipt.anchoredAt))) {
      return false;
    }

    // off / dry-run 또는 RPC 미설정 시 외부 네트워크 호출 0 (형식 검증만 수행)
    if (this.mode !== "base-sepolia" || !this.rpcUrl || !this.contractAddress) {
      return true;
    }

    // base-sepolia + RPC URL 설정 시에만 온체인 상태 조회 (B5 허용 경로: badge-ledger/**/anchor/**)
    const callData = encodeFunctionData({
      abi: SEASON_ANCHOR_ABI,
      functionName: "anchored",
      args: [payload.seasonIdOnChain],
    });

    const response = await fetch(this.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_call",
        params: [{ to: this.contractAddress, data: callData }, "latest"],
      }),
    });

    if (!response.ok) {
      return false;
    }

    const body = (await response.json()) as { result?: `0x${string}` };
    if (!body.result || body.result === "0x") {
      return false;
    }

    const [onChainRoot, onChainPolicyHash, onChainTotalEligible, anchoredAt] = decodeFunctionResult({
      abi: SEASON_ANCHOR_ABI,
      functionName: "anchored",
      data: body.result,
    });

    return (
      anchoredAt > 0n &&
      onChainRoot.toLowerCase() === payload.merkleRoot.toLowerCase() &&
      onChainPolicyHash.toLowerCase() === payload.policyHash.toLowerCase() &&
      Number(onChainTotalEligible) === payload.totalEligible
    );
  }
}
