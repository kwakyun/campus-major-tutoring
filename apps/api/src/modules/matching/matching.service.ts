import { Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { SessionUser } from "../auth/session-user";
import { ReferenceService } from "../reference/reference.service";
import {
  CreateLearningRequestInput,
  LearningRequestRecord,
  LearningRequestsRepository,
  LearningRequestStatus,
  MatchingFailureReason,
} from "./learning-requests.repository";
import { CreateWaitlistInput, WaitlistEntriesRepository, WaitlistEntryRecord } from "./waitlist-entries.repository";

function requireLearner(user: SessionUser): void {
  if (!user.roles.includes("learner")) {
    throw new DomainError("FORBIDDEN", "learner 역할이 필요합니다.");
  }
}

/** 학습 요청·대기 신청. 수요 분석(RAG) 기능도 이 모듈에서 확장한다. */
@Injectable()
export class MatchingService {
  constructor(
    private readonly learningRequests: LearningRequestsRepository,
    private readonly waitlist: WaitlistEntriesRepository,
    private readonly reference: ReferenceService,
  ) {}

  createRequest(user: SessionUser, body: CreateLearningRequestInput): LearningRequestRecord {
    requireLearner(user);
    if (!body?.goal || !body?.lifeZoneId) {
      throw new DomainError("VALIDATION_ERROR", "goal·lifeZoneId는 필수입니다.");
    }
    this.reference.requireLifeZone(body.lifeZoneId);
    // level은 자기신고이며 값이 없어도("수준 확인 필요") 부적격으로 처리하지 않는다(data-model.md §7).
    return this.learningRequests.create(user.userId, body);
  }

  listMine(user: SessionUser): LearningRequestRecord[] {
    requireLearner(user);
    return this.learningRequests.listByLearner(user.userId);
  }

  getRequest(user: SessionUser, id: string): LearningRequestRecord {
    return this.learningRequests.requireOwnedOrOperator(id, user);
  }

  withdrawRequest(user: SessionUser, id: string): LearningRequestRecord {
    return this.learningRequests.withdraw(id, user.userId);
  }

  /** 조건에 맞는 교육자가 없을 때 대기 신청. 같은 요청에 활성 대기 신청이 있으면 기존 레코드를 돌려준다. */
  registerWaitlist(user: SessionUser, id: string, body: CreateWaitlistInput): WaitlistEntryRecord & { isNew: boolean } {
    const request = this.learningRequests.requireOwnedOrOperator(id, user);
    if (request.learnerId !== user.userId) {
      throw new DomainError("FORBIDDEN", "본인 학습 요청에만 대기 신청을 등록할 수 있습니다.");
    }
    const { record, isNew } = this.waitlist.create(id, user.userId, body ?? {});
    return { ...record, isNew };
  }

  withdrawWaitlist(user: SessionUser, waitlistId: string): WaitlistEntryRecord {
    return this.waitlist.withdraw(waitlistId, user.userId);
  }

  listRequestsForAdmin(status?: string): LearningRequestRecord[] {
    return this.learningRequests.listForAdmin(status);
  }

  listWaitlistForAdmin(status?: string): WaitlistEntryRecord[] {
    return this.waitlist.listForAdmin(status);
  }

  /** 운영자 보조: 상태 전이와 사유·메모만 기록한다(허위 매칭 금지). */
  assist(id: string, status: LearningRequestStatus, reason: MatchingFailureReason | null, note: string | null) {
    return this.learningRequests.assist(id, status, reason, note);
  }
}
