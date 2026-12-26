import { Injectable } from "@nestjs/common";
import { DomainError } from "../../../common/errors";
import {
  AI_QUOTA_POLICY,
  AI_RATE_LIMITS,
  type AiUsageKind,
} from "../../../common/ports/ai-quota.policy";
import {
  AiUsageRepository,
  type AiUsageEventRecord,
  type CreateAiUsageEventInput,
} from "./ai-usage.repository";

export interface AiUsageBucket {
  used: number;
  monthlyLimit: number;
  hardCap: number;
}

export interface AiUsageSummary {
  periodStart: string;
  periodEnd: string;
  curriculumDraft: AiUsageBucket;
  textbook: AiUsageBucket;
}

export interface CurriculumDraftQuotaView {
  periodEnd: string;
  curriculumDraftUsed: number;
  curriculumDraftLimit: number;
}

export interface AssertQuotaOptions {
  /** 보너스 한도가 부여되더라도 hardCap(30/3)은 절대 초과할 수 없다. */
  bonusLimit?: number;
  now?: Date;
}

/**
 * D-C4 확정 AI 쿼터 · 속도 제한 · 사용량 계측 서비스.
 * - 월 한도: 초안 20회 / 교재 2권 초과 시 429 AI_QUOTA_EXCEEDED
 * - 하드캡: 초안 30회 / 교재 3권 (어떤 경우에도 초과 불가)
 * - 속도 제한: 초안 매 시간 5회, 교재 동시 잡 1개
 * - 차감 원칙: 성공한 LLM 생성만 차감(실패·타임아웃·재시도·규칙 기반 폴백은 0 차감)
 */
@Injectable()
export class AiQuotaService {
  constructor(private readonly repo: AiUsageRepository) {}

  getCurrentPeriod(now: Date = new Date()): { periodStart: string; periodEnd: string } {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));
    return {
      periodStart: start.toISOString(),
      periodEnd: end.toISOString(),
    };
  }

  /**
   * LLM 생성 진입 전 월 한도·하드캡·매 시간 제한을 검증한다.
   * 초과 시 429 AI_QUOTA_EXCEEDED를 던진다.
   */
  assertCanGenerate(tutorId: string, kind: AiUsageKind, options: AssertQuotaOptions = {}): void {
    const now = options.now ?? new Date();
    const { periodStart, periodEnd } = this.getCurrentPeriod(now);
    const rule = AI_QUOTA_POLICY[kind];
    const used = this.repo.countBillableInPeriod(tutorId, kind, periodStart, periodEnd);

    // 1) 절대 상한(하드캡) 검사 — 보너스·정책 조정 포함 어떤 경우에도 초과 불가
    if (used >= rule.hardCap) {
      const label = kind === "curriculumDraft" ? "AI 커리큘럼 초안" : "AI 교재 PDF";
      throw new DomainError(
        "AI_QUOTA_EXCEEDED",
        `월간 ${label} 생성 절대 상한(${rule.hardCap}회)에 도달했습니다.`,
      );
    }

    // 2) 월간 기본 한도(보너스 반영 시에도 hardCap으로 클램프)
    const bonus = Math.max(0, Math.trunc(options.bonusLimit ?? 0));
    const effectiveLimit = Math.min(rule.monthlyLimit + bonus, rule.hardCap);
    if (used >= effectiveLimit) {
      const label = kind === "curriculumDraft" ? "AI 커리큘럼 초안" : "AI 교재 PDF";
      const unit = kind === "curriculumDraft" ? "회" : "권";
      throw new DomainError(
        "AI_QUOTA_EXCEEDED",
        `월간 ${label} 생성 한도(${effectiveLimit}${unit})를 모두 사용했습니다.`,
      );
    }

    // 3) 초안 매 시간 속도 제한(매 시간 5회)
    if (kind === "curriculumDraft") {
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
      const recentCount = this.repo.countBillableSince(tutorId, kind, oneHourAgo);
      if (recentCount >= AI_RATE_LIMITS.curriculumDraftPerHour) {
        throw new DomainError(
          "AI_QUOTA_EXCEEDED",
          `매 시간 AI 커리큘럼 초안 생성 한도(매 시간 ${AI_RATE_LIMITS.curriculumDraftPerHour}회)를 초과했습니다. 잠시 후 다시 시도해주세요.`,
        );
      }
    }
  }

  /** 교재 동시 생성 작업 슬롯(최대 1개) 획득. 이미 진행 중이면 409 CONDITION_NOT_MET. */
  acquireTextbookJobSlot(tutorId: string, exportId: string): void {
    const acquired = this.repo.tryAcquireTextbookJob(
      tutorId,
      exportId,
      AI_RATE_LIMITS.concurrentTextbookJobs,
    );
    if (!acquired) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        `동시에 진행할 수 있는 교재 PDF 생성 작업은 최대 ${AI_RATE_LIMITS.concurrentTextbookJobs}개입니다.`,
      );
    }
  }

  releaseTextbookJobSlot(tutorId: string, exportId: string): void {
    this.repo.releaseTextbookJob(tutorId, exportId);
  }

  recordUsage(input: CreateAiUsageEventInput): AiUsageEventRecord {
    return this.repo.record(input);
  }

  listUsageEvents(tutorId: string): AiUsageEventRecord[] {
    return this.repo.listByTutor(tutorId);
  }

  getUsageSummary(tutorId: string, now: Date = new Date()): AiUsageSummary {
    const { periodStart, periodEnd } = this.getCurrentPeriod(now);
    const draftUsed = this.repo.countBillableInPeriod(
      tutorId,
      "curriculumDraft",
      periodStart,
      periodEnd,
    );
    const textbookUsed = this.repo.countBillableInPeriod(
      tutorId,
      "textbook",
      periodStart,
      periodEnd,
    );

    return {
      periodStart,
      periodEnd,
      curriculumDraft: {
        used: draftUsed,
        monthlyLimit: AI_QUOTA_POLICY.curriculumDraft.monthlyLimit,
        hardCap: AI_QUOTA_POLICY.curriculumDraft.hardCap,
      },
      textbook: {
        used: textbookUsed,
        monthlyLimit: AI_QUOTA_POLICY.textbook.monthlyLimit,
        hardCap: AI_QUOTA_POLICY.textbook.hardCap,
      },
    };
  }

  getCurriculumDraftQuota(tutorId: string, now: Date = new Date()): CurriculumDraftQuotaView {
    const summary = this.getUsageSummary(tutorId, now);
    return {
      periodEnd: summary.periodEnd,
      curriculumDraftUsed: summary.curriculumDraft.used,
      curriculumDraftLimit: summary.curriculumDraft.monthlyLimit,
    };
  }
}
