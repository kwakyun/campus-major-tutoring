import type { NextTutorTierInfo, TutorTier } from "../identity/tutor-tier.policy";
import type { PaymentMethod } from "./payment-gateway.port";

export type { PaymentMethod, TutorTier, NextTutorTierInfo };

export type ObligationStatus =
  | "pending"
  | "authorized"
  | "captured"
  | "refunded"
  | "cancelled";

export type PaymentTransactionStatus =
  | "authorized"
  | "captured"
  | "refunded"
  | "failed";

export interface PaymentObligationRecord {
  id: string;
  bookingId: string;
  learnerId: string;
  tutorId: string;
  totalAmount: number; // 학습자 최종 결제액 (KRW)
  learnerFeeAmount: number; // 학습자 수수료 (0원)
  educatorFeeBps: number; // 실제 적용 교육자 수수료율 (기본 1500 = 15%)
  educatorFeeAmount: number; // 플랫폼 수수료
  tutorPayoutAmount: number; // 교육자 정산 예정액
  depositAmount: number; // 보증금 (미정 정책은 0 또는 별도 지정)
  tutorTier?: TutorTier;
  baseFeeBps?: number;
  discountBps?: number;
  effectiveFeeBps?: number;
  status: ObligationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentTransactionRecord {
  id: string;
  bookingId: string;
  idempotencyKey: string;
  gatewayMode: string;
  paymentMethod: PaymentMethod;
  amount: number;
  receiptNo: string;
  status: PaymentTransactionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePaymentObligationInput {
  bookingId: string;
  learnerId: string;
  tutorId: string;
  agreedPriceAmount: number;
  depositAmount?: number;
  educatorFeeBps?: number;
}

export interface TutorSettlementItem {
  obligationId: string;
  bookingId: string;
  learnerId: string;
  totalAmount: number;
  educatorFeeBps: number;
  educatorFeeAmount: number;
  tutorPayoutAmount: number;
  tutorTier?: TutorTier;
  baseFeeBps?: number;
  discountBps?: number;
  effectiveFeeBps?: number;
  status: ObligationStatus;
  receiptNo?: string;
  paymentMethod?: PaymentMethod;
  createdAt: string;
  updatedAt: string;
}

export interface TutorSettlementSummary {
  tutorId: string;
  tier: TutorTier;
  tierLabel: string;
  baseFeeBps: number;
  discountBps: number;
  effectiveFeeBps: number;
  feeRateBps: number;
  completedCount: number;
  averageRating: number | null;
  nextTier: NextTutorTierInfo | null;
  pendingAmount: number;
  authorizedEscrowAmount: number;
  capturedPayoutAmount: number;
  totalPlatformFeeAmount: number;
  totalCount: number;
  items: TutorSettlementItem[];
}
