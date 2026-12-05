export type PaymentMethod = "card" | "bank_transfer" | "virtual_account" | "mock_escrow";

export type PaymentGatewayMode = "fake" | "pg_sandbox" | "pg_live";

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
  gatewayMode: PaymentGatewayMode;
  status: "authorized";
  authorizedAt: string;
}

export interface CaptureEscrowInput {
  bookingId: string;
  transactionId: string;
  amount: number;
}

export interface CaptureEscrowResult {
  transactionId: string;
  status: "captured";
  capturedAt: string;
}

export interface RefundEscrowInput {
  bookingId: string;
  transactionId: string;
  amount: number;
  reason?: string;
}

export interface RefundEscrowResult {
  transactionId: string;
  status: "refunded";
  refundedAt: string;
}

/**
 * 에스크로 결제 게이트웨이 추상화 포트.
 * 로컬/테스트 환경(Fake/Mock)과 상용 PG(Sandbox/Live) 구현체를 교체 가능하게 분리한다.
 */
export interface PaymentGatewayPort {
  authorizeEscrow(input: AuthorizeEscrowInput): Promise<AuthorizeEscrowResult>;
  captureEscrow(input: CaptureEscrowInput): Promise<CaptureEscrowResult>;
  refundEscrow(input: RefundEscrowInput): Promise<RefundEscrowResult>;
}

export const PAYMENT_GATEWAY_PORT = Symbol("PAYMENT_GATEWAY_PORT");
