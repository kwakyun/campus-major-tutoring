import { apiEndpoint } from "../generated/api-operations";
import { request } from "./http";

export type TutorPlanCode = "free" | "pro_monthly";
export type TutorSubscriptionStatus = "active" | "canceled" | "expired";
export type SubscriptionPaymentMethod = "card" | "bank_transfer" | "easy_pay";

export interface TutorSubscriptionRecord {
  tutorId: string;
  planCode: TutorPlanCode;
  status: TutorSubscriptionStatus;
  monthlyPriceKrw: number;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  receiptNo: string | null;
}

export async function getMySubscription(): Promise<TutorSubscriptionRecord> {
  return request<TutorSubscriptionRecord>(apiEndpoint("GET /tutor/subscription"));
}

export async function subscribeTutorPro(
  paymentMethod: SubscriptionPaymentMethod = "card",
): Promise<TutorSubscriptionRecord> {
  return request<TutorSubscriptionRecord>(apiEndpoint("POST /tutor/subscription/subscribe"), {
    body: JSON.stringify({ paymentMethod }),
  });
}

export async function cancelTutorSubscription(): Promise<TutorSubscriptionRecord> {
  return request<TutorSubscriptionRecord>(apiEndpoint("POST /tutor/subscription/cancel"), {
    body: JSON.stringify({}),
  });
}
