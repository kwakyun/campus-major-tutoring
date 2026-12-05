export type PaymentMethod = "card" | "bank_transfer" | "easy_pay";

export interface AuthorizeEscrowInput {
  bookingId: string;
  learnerId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  idempotencyKey: string;
}

export interface AuthorizeEscrowResult {
  transactionId: string;
  receiptNo: string;
  gatewayMode: string;
  authorizedAt: string;
  status: "authorized";
}

export interface CaptureEscrowInput {
  bookingId: string;
  transactionId?: string;
  amount: number;
}

export interface CaptureEscrowResult {
  transactionId: string;
  capturedAt: string;
  status: "captured";
}

export interface RefundEscrowInput {
  bookingId: string;
  transactionId?: string;
  amount: number;
  reason?: string;
}

export interface RefundEscrowResult {
  transactionId: string;
  refundedAt: string;
  status: "refunded";
}

/**
 * 결제 게이트웨이 포트.
 * 도메인 계층은 이 인터페이스에만 의존하며, 로컬/테스트 환경에서는 TestEscrowPaymentGateway를,
 * 추후 상용 PG 연동 시에는 라이브 PG 어댑터를 주입한다.
 */
export interface PaymentGatewayPort {
  authorizeEscrow(input: AuthorizeEscrowInput): Promise<AuthorizeEscrowResult> | AuthorizeEscrowResult;
  captureEscrow(input: CaptureEscrowInput): Promise<CaptureEscrowResult> | CaptureEscrowResult;
  refundEscrow(input: RefundEscrowInput): Promise<RefundEscrowResult> | RefundEscrowResult;
}

export const PAYMENT_GATEWAY = Symbol("PAYMENT_GATEWAY");
