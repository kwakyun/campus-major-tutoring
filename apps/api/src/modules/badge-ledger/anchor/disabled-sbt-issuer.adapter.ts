import { Injectable } from "@nestjs/common";
import { DomainError } from "../../../common/errors";
import type { SbtClaimIntent, SbtIssuerPort } from "../../../common/ports/sbt-issuer.port";

/**
 * W2-F 기본 SBT 발급 어댑터 (비활성).
 * W4-B에서 ERC-5192 구현으로 교체할 수 있도록 SbtIssuerPort 계약을 고정한다.
 */
@Injectable()
export class DisabledSbtIssuer implements SbtIssuerPort {
  public readonly available = false;

  async prepareClaim(_tutorId: string, _seasonId: string): Promise<SbtClaimIntent> {
    throw new DomainError(
      "CONDITION_NOT_MET",
      "SBT 발급 기능은 현재 비활성 상태입니다(W4-B ERC-5192 구현 예정).",
    );
  }

  async submitClaim(_intent: SbtClaimIntent): Promise<{ txHash: `0x${string}`; tokenId: string }> {
    throw new DomainError(
      "CONDITION_NOT_MET",
      "SBT 민팅 기능은 현재 비활성 상태입니다(W4-B ERC-5192 구현 예정).",
    );
  }
}
