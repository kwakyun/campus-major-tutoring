import type { TimeWindow } from "../course/course.types";

export type WaitlistStatus = "open" | "notified" | "matched" | "expired" | "withdrawn";

export interface WaitlistEntryRecord {
  id: string;
  learningRequestId: string;
  learnerId: string;
  desiredWindows: TimeWindow[];
  alternativeTimeAccepted: boolean;
  notifyConsent: boolean;
  status: WaitlistStatus;
  createdAt: string;
  expiresAt: string | null;
}

export interface CreateWaitlistInput {
  desiredWindows?: TimeWindow[];
  alternativeTimeAccepted?: boolean;
  notifyConsent?: boolean;
}

export interface WaitlistEntriesRepositoryPort {
  create(
    learningRequestId: string,
    learnerId: string,
    input: CreateWaitlistInput,
  ): { record: WaitlistEntryRecord; isNew: boolean };
  findById(id: string): WaitlistEntryRecord | undefined;
  withdraw(id: string, learnerId: string): WaitlistEntryRecord;
  listByLearner(learnerId: string): WaitlistEntryRecord[];
  listForAdmin(status?: string): WaitlistEntryRecord[];
}

export const WAITLIST_REPOSITORY = Symbol("WAITLIST_REPOSITORY");
