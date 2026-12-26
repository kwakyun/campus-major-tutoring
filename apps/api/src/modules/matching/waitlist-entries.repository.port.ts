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
  ): Promise<{ record: WaitlistEntryRecord; isNew: boolean }>;
  findById(id: string): Promise<WaitlistEntryRecord | undefined>;
  withdraw(id: string, learnerId: string): Promise<WaitlistEntryRecord>;
  listByLearner(learnerId: string): Promise<WaitlistEntryRecord[]>;
  listForAdmin(status?: string): Promise<WaitlistEntryRecord[]>;
}

export const WAITLIST_REPOSITORY = Symbol("WAITLIST_REPOSITORY");
