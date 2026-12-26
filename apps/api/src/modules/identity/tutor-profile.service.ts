import { Injectable, Optional } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { SessionUser } from "../auth/session-user";
import { BillingService } from "../billing/billing.service";
import { CourseService } from "../course/course.service";
import { ReviewsService } from "../reviews/reviews.service";
import { VerificationsService } from "../verifications/verifications.service";
import { TutorProfileRecord, TutorProfileRepository } from "./tutor-profile.repository";
import { evaluateTutorTier, type TutorTierSummary } from "./tutor-tier.policy";

const MAX_BATCH_IDS = 50;

export interface UpsertTutorProfileInput {
  selfReportedSchool?: string;
  selfReportedMajor?: string;
  selfReportedCareer?: Array<{ label: string; verified?: boolean }>;
}

/**
 * 실명 표시 데이터가 아직 없다(M0 사용자 저장소 이후 연결).
 * 실명을 노출할 수 없으므로 사용자 ID 기반의 비식별 라벨을 쓴다.
 */
function displayNameFor(userId: string): string {
  return `교육자-${userId.slice(-4)}`;
}

@Injectable()
export class TutorProfileService {
  constructor(
    private readonly profiles: TutorProfileRepository,
    private readonly verifications: VerificationsService,
    private readonly courses: CourseService,
    @Optional() private readonly reviews?: ReviewsService,
    @Optional() private readonly billing?: BillingService,
  ) {}

  async getMyTier(tutorId: string): Promise<TutorTierSummary> {
    if (this.billing) {
      return this.billing.getTutorTierSummary(tutorId);
    }
    const reviewStats = this.reviews ? await this.reviews.getTutorReviewStats(tutorId) : undefined;
    return evaluateTutorTier({
      tutorId,
      completedCount: 0,
      averageRating: reviewStats?.averageRating ?? null,
    });
  }

  async upsert(user: SessionUser, body: UpsertTutorProfileInput): Promise<TutorProfileRecord> {
    if (!user.roles.includes("tutor")) {
      throw new DomainError("FORBIDDEN", "tutor 역할이 필요합니다.");
    }
    return this.profiles.upsert(user.userId, body ?? {});
  }

  /**
   * 공개 교육자 프로필. teachingEvidence는 verificationBadges와 분리된 최상위 필드로 둔다
   * (authorization.md §5 — 둘을 하나의 신뢰도 점수로 합치지 않는다).
   */
  async getPublicProfile(id: string) {
    const [profile, evidence, verificationBadges, reviewStats] = await Promise.all([
      this.profiles.findByUserId(id),
      this.courses.listTeachingEvidence(id),
      this.verifications.listVerifiedBadges(id),
      this.reviews
        ? this.reviews.getTutorReviewStats(id)
        : Promise.resolve({
            tutorId: id,
            reviewCount: 0,
            averageRating: null,
          }),
    ]);

    return {
      id,
      displayName: displayNameFor(id),
      educatorType: "independent_freelancer" as const,
      school: profile?.selfReportedSchool ?? null,
      major: profile?.selfReportedMajor ?? null,
      selfReportedCareer: profile?.selfReportedCareer ?? [],
      verificationBadges,
      teachingEvidence: {
        sampleDescription: evidence[0]?.sampleDescription ?? null,
        expectedOutcomes: evidence.map((c) => c.expectedOutcome).filter((v): v is string => Boolean(v)),
        reviewSummary: {
          reviewCount: reviewStats.reviewCount,
          averageRating: reviewStats.averageRating,
        },
      },
    };
  }

  /** IMP-01-R11: 여러 튜터의 인증 배지 요약. ids 순서 유지, 중복 제거, 1~50개. */
  async listPublicSummaries(idsParam?: string) {
    const ids = [...new Set((idsParam ?? "").split(",").map((v) => v.trim()).filter(Boolean))];
    if (ids.length === 0) {
      throw new DomainError("VALIDATION_ERROR", "ids 쿼리에 튜터 ID를 1개 이상 넣어주세요.");
    }
    if (ids.length > MAX_BATCH_IDS) {
      throw new DomainError("VALIDATION_ERROR", `ids는 최대 ${MAX_BATCH_IDS}개까지 조회할 수 있습니다.`);
    }
    const items = await Promise.all(
      ids.map(async (id) => ({
        id,
        displayName: displayNameFor(id),
        verificationBadges: await this.verifications.listVerifiedBadges(id),
      })),
    );
    return { items };
  }
}
