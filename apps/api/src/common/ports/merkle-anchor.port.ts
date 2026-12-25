export type AnchorMode = "off" | "dry-run" | "base-sepolia";
export const BASE_SEPOLIA_CHAIN_ID = 84532 as const;
export const BASE_MAINNET_CHAIN_ID = 8453 as const; // 금지 — 코드에서 거부

export interface AnchorPayloadInput {
  seasonId: string; // "2027-S1"
  seasonIdOnChain: number; // year*10 + term (S1=1, S2=2, W=0) → 20271
  merkleRoot: `0x${string}`;
  policyHash: `0x${string}`;
  totalEligible: number;
}

export interface AnchorPayload extends AnchorPayloadInput {
  chainId: typeof BASE_SEPOLIA_CHAIN_ID;
  contractAddress: `0x${string}` | null;
  functionName: "commitSeason";
  /** viem encodeFunctionData("commitSeason", [uint16, bytes32, bytes32, uint32]) 결과. contractAddress 없으면 null */
  calldata: `0x${string}` | null;
}

export interface AnchorReceipt {
  txHash: `0x${string}`;
  chainId: typeof BASE_SEPOLIA_CHAIN_ID;
  blockNumber: number | null;
  explorerUrl: string | null;
  anchoredAt: string;
}

export interface MerkleAnchorPort {
  readonly mode: AnchorMode;
  /** 순수 계산, 네트워크 0 */
  buildPayload(input: AnchorPayloadInput): AnchorPayload;
  /** dry-run = 가짜 영수증 반환(네트워크 0). base-sepolia = 사람이 명시 호출할 때만 실제 전송. off = DomainError */
  anchor(payload: AnchorPayload): Promise<AnchorReceipt>;
  verifyProof(leaf: `0x${string}`, proof: `0x${string}`[], root: `0x${string}`): boolean;
  /** 앵커 tx가 실제 커밋한 root와 일치하는지 확인(RPC 없으면 dry-run에서 형식 검증만) */
  verifyReceipt(receipt: AnchorReceipt, payload: AnchorPayload): Promise<boolean>;
}

export const MERKLE_ANCHOR = Symbol("MERKLE_ANCHOR");
