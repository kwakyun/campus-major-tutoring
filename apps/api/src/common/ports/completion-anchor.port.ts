import { keccak256, toBytes } from "viem";
import { BASE_MAINNET_CHAIN_ID } from "./merkle-anchor.port";

/**
 * Base L2 하이브리드 수업 완료 증명 앵커 공용 포트 (V5.1 D-V51-5).
 * B2 규칙: @nestjs/*, pg, modules/** 값 import 금지.
 * PII(실명·학번·학과·연락처·채팅·결제액·후기)는 절대 leaf/calldata에 포함하지 않는다.
 */

export type CompletionAnchorMode = "off" | "dry-run" | "base-sepolia";

export const COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID = 84532 as const;
export { BASE_MAINNET_CHAIN_ID };

export interface CompletionLeafInput {
  bookingId: string;
  decidedAtIso: string;
  learnerPseudoId: `0x${string}`;
  tutorPseudoId: `0x${string}`;
}

export interface CompletionAnchorReceipt {
  mode: CompletionAnchorMode;
  leafHash: `0x${string}`;
  chainId: typeof COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID;
  txHash: `0x${string}` | null;
  calldata: `0x${string}` | null;
  explorerUrl: string | null;
  anchoredAt: string;
}

export interface CompletionAnchorPort {
  readonly mode: CompletionAnchorMode;
  buildLeaf(input: CompletionLeafInput): `0x${string}`;
  anchor(leaf: `0x${string}`): Promise<CompletionAnchorReceipt>;
}

export const COMPLETION_ANCHOR = Symbol("COMPLETION_ANCHOR");

/**
 * Base Sepolia(84532) 외 체인 ID(특히 Base 메인넷 8453)를 명시 거부한다.
 */
export function assertAllowedCompletionAnchorChainId(
  chainId: number,
): typeof COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID {
  if (chainId === BASE_MAINNET_CHAIN_ID) {
    throw new Error(
      `Base mainnet (chainId=${BASE_MAINNET_CHAIN_ID}) is forbidden for completion anchoring. Use Base Sepolia (${COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID}).`,
    );
  }
  if (chainId !== COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID) {
    throw new Error(
      `Unsupported completion anchor chainId=${chainId}. Only Base Sepolia (${COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID}) is allowed.`,
    );
  }
  return COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID;
}

/**
 * 익명 가명 ID 생성: keccak256(utf8("cmt-pseudo-v1|" + pepper + "|" + userId))
 */
export function computePseudoId(pepper: string, userId: string): `0x${string}` {
  return keccak256(toBytes(`cmt-pseudo-v1|${pepper}|${userId}`));
}

/**
 * 양측 완료 확인 시점 leaf 해시 생성 (PII 0건):
 * keccak256(utf8("cmt-completion-v1|" + bookingId + "|" + decidedAtIso + "|" + learnerPseudoId + "|" + tutorPseudoId))
 */
export function buildCompletionLeaf(input: CompletionLeafInput): `0x${string}` {
  const preimage = `cmt-completion-v1|${input.bookingId}|${input.decidedAtIso}|${input.learnerPseudoId}|${input.tutorPseudoId}`;
  return keccak256(toBytes(preimage));
}
