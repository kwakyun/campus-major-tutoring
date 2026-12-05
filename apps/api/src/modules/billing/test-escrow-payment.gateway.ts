import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DomainError } from "../../common/errors";
import {
  AuthorizeEscrowInput,
  AuthorizeEscrowResult,
  CaptureEscrowInput,
  CaptureEscrowResult,
  PaymentGatewayPort,
  RefundEscrowInput,
  RefundEscrowResult,
} from "./payment-gateway.port";

/**
 * 테스트 전용 에스크로 결제 게이트웨이.
 * - APP_ENV=production 환경에서는 명시적으로 차단한다.
 * - PAYMENT_MODE=fake 또는 test 환경에서만 승인/정산/환불을 시뮬레이션한다.
 */
@Injectable()
export class TestEscrowPaymentGateway implements PaymentGatewayPort {
  private assertTestModeAllowed(): void {
    const appEnv = (process.env.APP_ENV ?? "local").toLowerCase();
    const paymentMode = (process.env.PAYMENT_MODE ?? "fake").toLowerCase();

    if (appEnv === "production") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "운영 환경(APP_ENV=production)에서는 테스트 에스크로 결제 게이트웨이를 사용할 수 없습니다.",
      );
    }

    if (paymentMode !== "fake" && paymentMode !== "test") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "테스트 에스크로 결제는 PAYMENT_MODE=fake 또는 test 환경에서만 동작합니다.",
      );
    }
  }

  authorizeEscrow(input: AuthorizeEscrowInput): AuthorizeEscrowResult {
    this.assertTestModeAllowed();
    if (input.amount < 0) {
      throw new DomainError("VALIDATION_ERROR", "결제 금액은 0원 이상이어야 합니다.");
    }

    const now = new Date();
    const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, "");
    const suffix = randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();

    return {
      transactionId: `tx-${randomUUID().slice(0, 12)}`,
      receiptNo: `RCP-${dateStamp}-${suffix}`,
      gatewayMode: "test_escrow",
      authorizedAt: now.toISOString(),
      status: "authorized",
    };
  }

  captureEscrow(input: CaptureEscrowInput): CaptureEscrowResult {
    this.assertTestModeAllowed();
    return {
      transactionId: input.transactionId ?? `tx-cap-${randomUUID().slice(0, 8)}`,
      capturedAt: new Date().toISOString(),
      status: "captured",
    };
  }

  refundEscrow(input: RefundEscrowInput): RefundEscrowResult {
    this.assertTestModeAllowed();
    return {
      transactionId: input.transactionId ?? `tx-ref-${randomUUID().slice(0, 8)}`,
      refundedAt: new Date().toISOString(),
      status: "refunded",
    };
  }
}
