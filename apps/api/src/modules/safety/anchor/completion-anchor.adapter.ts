import { Injectable } from "@nestjs/common";
import { encodeFunctionData } from "viem";
import { DomainError } from "../../../common/errors";
import {
  assertAllowedCompletionAnchorChainId,
  buildCompletionLeaf,
  COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID,
  type CompletionAnchorMode,
  type CompletionAnchorPort,
  type CompletionAnchorReceipt,
  type CompletionLeafInput,
} from "../../../common/ports/completion-anchor.port";
import { COMPLETION_REGISTRY_ABI } from "./completion-anchor.abi";

const HEX_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;
const HEX_ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/;

export interface CompletionAnchorAdapterOptions {
  mode?: CompletionAnchorMode;
  chainId?: number;
  contractAddress?: string | null;
  rpcUrl?: string | null;
  env?: NodeJS.ProcessEnv;
}

export function resolveCompletionAnchorMode(
  override?: CompletionAnchorMode,
  env: NodeJS.ProcessEnv = process.env,
): CompletionAnchorMode {
  const raw = (override ?? env.COMPLETION_ANCHOR_MODE?.trim() ?? "off").toLowerCase();
  if (raw === "off" || raw === "dry-run" || raw === "base-sepolia") {
    return raw;
  }
  throw new DomainError(
    "VALIDATION_ERROR",
    `유효하지 않은 COMPLETION_ANCHOR_MODE(${raw})입니다. off | dry-run | base-sepolia 중 하나여야 합니다.`,
  );
}

export function encodeCompletionAnchorCalldata(leafHash: `0x${string}`): `0x${string}` {
  if (!HEX_HASH_REGEX.test(leafHash)) {
    throw new DomainError("VALIDATION_ERROR", "leafHash는 32바이트 0x hex 문자열이어야 합니다.");
  }
  return encodeFunctionData({
    abi: COMPLETION_REGISTRY_ABI,
    functionName: "anchor",
    args: [leafHash],
  });
}

/**
 * Base L2 하이브리드 수업 완료 증명 어댑터 (CompletionAnchorPort 구현).
 * - off (기본): 앵커 비활성, anchor() 호출 시 거부(네트워크 0)
 * - dry-run: calldata만 생성·반환, txHash=null, 네트워크 호출 0
 * - base-sepolia: chainId 84532 전용(메인넷 8453 즉시 거부). 에이전트 자동 서명·전송 금지(calldata만 준비)
 * - PII 0: leaf와 calldata에는 오직 bytes32 해시만 포함된다.
 */
@Injectable()
export class CompletionAnchorAdapter implements CompletionAnchorPort {
  public readonly mode: CompletionAnchorMode;
  public readonly chainId: typeof COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID;
  public readonly contractAddress: `0x${string}` | null;
  public readonly rpcUrl: string | null;

  constructor(options?: CompletionAnchorAdapterOptions) {
    const env = options?.env ?? process.env;
    const rawChainId =
      options?.chainId !== undefined
        ? options.chainId
        : env.COMPLETION_ANCHOR_CHAIN_ID?.trim()
          ? Number(env.COMPLETION_ANCHOR_CHAIN_ID.trim())
          : COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID;

    this.chainId = assertAllowedCompletionAnchorChainId(rawChainId);
    this.mode = resolveCompletionAnchorMode(options?.mode, env);

    const rawContract =
      options?.contractAddress !== undefined
        ? options.contractAddress
        : env.COMPLETION_ANCHOR_CONTRACT_ADDRESS?.trim() || null;

    if (rawContract !== null) {
      if (!HEX_ADDRESS_REGEX.test(rawContract)) {
        throw new DomainError(
          "VALIDATION_ERROR",
          `유효하지 않은 완료 증명 컨트랙트 주소입니다: ${rawContract}`,
        );
      }
      this.contractAddress = rawContract as `0x${string}`;
    } else {
      this.contractAddress = null;
    }

    this.rpcUrl =
      options?.rpcUrl !== undefined
        ? options.rpcUrl
        : env.COMPLETION_ANCHOR_RPC_URL?.trim() || null;
  }

  buildLeaf(input: CompletionLeafInput): `0x${string}` {
    return buildCompletionLeaf(input);
  }

  async anchor(leaf: `0x${string}`): Promise<CompletionAnchorReceipt> {
    assertAllowedCompletionAnchorChainId(this.chainId);

    if (this.mode === "off") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "COMPLETION_ANCHOR_MODE=off 상태에서는 완료 증명 앵커를 실행할 수 없습니다.",
      );
    }

    const calldata = encodeCompletionAnchorCalldata(leaf);
    const anchoredAt = new Date().toISOString();

    if (this.mode === "dry-run") {
      return {
        mode: "dry-run",
        leafHash: leaf,
        chainId: this.chainId,
        txHash: null,
        calldata,
        explorerUrl: null,
        anchoredAt,
      };
    }

    // base-sepolia 모드: 에이전트 자동 서명/브로드캐스트 금지.
    // 사람이 docs/operations/completion-anchor-runbook.md 절차로 cast send 실행할 수 있도록 calldata만 반환한다.
    return {
      mode: "base-sepolia",
      leafHash: leaf,
      chainId: this.chainId,
      txHash: null,
      calldata,
      explorerUrl: null,
      anchoredAt,
    };
  }
}
