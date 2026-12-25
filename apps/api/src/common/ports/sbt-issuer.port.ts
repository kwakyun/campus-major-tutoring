import type { SeasonBadgeTierCode } from "./season-badge.types";

export interface SbtClaimIntent {
  seasonId: string;
  seasonIdOnChain: number;
  tutorPseudoId: `0x${string}`;
  tierCode: SeasonBadgeTierCode;
  merkleProof: `0x${string}`[];
}

export interface SbtIssuerPort {
  /** W2: false (DisabledSbtIssuer) — W4-B에서 ERC-5192 구현으로 교체 */
  readonly available: boolean;
  prepareClaim(tutorId: string, seasonId: string): Promise<SbtClaimIntent>;
  submitClaim(intent: SbtClaimIntent): Promise<{ txHash: `0x${string}`; tokenId: string }>;
}

export const SBT_ISSUER = Symbol("SBT_ISSUER");
