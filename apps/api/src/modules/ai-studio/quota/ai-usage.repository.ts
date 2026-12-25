import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { AiTaskKind } from "../../../common/ports/ai-provider.port";
import type { AiUsageKind } from "../../../common/ports/ai-quota.policy";
import { ResettableForTest } from "../../../common/resettable";

export interface AiUsageEventRecord {
  id: string;
  tutorId: string;
  task: AiTaskKind;
  usageKind: AiUsageKind | null;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostKrw: number;
  cached: boolean;
  succeeded: boolean;
  /** 성공한 LLM 생성에만 true — 실패·타임아웃·재시도·규칙 기반 폴백은 false(미차감) */
  billable: boolean;
  createdAt: string;
}

export type CreateAiUsageEventInput = Omit<AiUsageEventRecord, "id" | "createdAt"> & {
  createdAt?: string;
};

/**
 * AI 사용량 이벤트 및 교재 동시 작업 슬롯 인메모리 저장소.
 * PostgreSQL 스키마는 db/migrations/0009_v4_ai_studio.sql (`ai_usage_events`)에 정의된다.
 */
@Injectable()
export class AiUsageRepository implements ResettableForTest {
  private events: AiUsageEventRecord[] = [];
  private activeTextbookJobs = new Map<string, Set<string>>();

  resetForTest(): void {
    this.events = [];
    this.activeTextbookJobs.clear();
  }

  record(input: CreateAiUsageEventInput): AiUsageEventRecord {
    const event: AiUsageEventRecord = {
      id: randomUUID(),
      tutorId: input.tutorId,
      task: input.task,
      usageKind: input.usageKind,
      modelId: input.modelId,
      inputTokens: Math.max(0, Math.trunc(input.inputTokens)),
      outputTokens: Math.max(0, Math.trunc(input.outputTokens)),
      estimatedCostKrw: Math.max(0, Number(input.estimatedCostKrw) || 0),
      cached: Boolean(input.cached),
      succeeded: Boolean(input.succeeded),
      billable: Boolean(input.billable && input.succeeded),
      createdAt: input.createdAt ?? new Date().toISOString(),
    };
    this.events.push(event);
    return { ...event };
  }

  listByTutor(tutorId: string): AiUsageEventRecord[] {
    return this.events.filter((e) => e.tutorId === tutorId).map((e) => ({ ...e }));
  }

  countBillableInPeriod(
    tutorId: string,
    usageKind: AiUsageKind,
    periodStartIso: string,
    periodEndIso: string,
  ): number {
    const startMs = new Date(periodStartIso).getTime();
    const endMs = new Date(periodEndIso).getTime();
    let count = 0;
    for (const event of this.events) {
      if (event.tutorId !== tutorId) continue;
      if (event.usageKind !== usageKind) continue;
      if (!event.succeeded || !event.billable) continue;
      const createdMs = new Date(event.createdAt).getTime();
      if (createdMs >= startMs && createdMs < endMs) {
        count += 1;
      }
    }
    return count;
  }

  countBillableSince(tutorId: string, usageKind: AiUsageKind, sinceIso: string): number {
    const sinceMs = new Date(sinceIso).getTime();
    let count = 0;
    for (const event of this.events) {
      if (event.tutorId !== tutorId) continue;
      if (event.usageKind !== usageKind) continue;
      if (!event.succeeded || !event.billable) continue;
      const createdMs = new Date(event.createdAt).getTime();
      if (createdMs >= sinceMs) {
        count += 1;
      }
    }
    return count;
  }

  tryAcquireTextbookJob(tutorId: string, exportId: string, maxConcurrent: number): boolean {
    let active = this.activeTextbookJobs.get(tutorId);
    if (!active) {
      active = new Set<string>();
      this.activeTextbookJobs.set(tutorId, active);
    }
    if (active.has(exportId)) return true;
    if (active.size >= maxConcurrent) return false;
    active.add(exportId);
    return true;
  }

  releaseTextbookJob(tutorId: string, exportId: string): void {
    const active = this.activeTextbookJobs.get(tutorId);
    if (!active) return;
    active.delete(exportId);
    if (active.size === 0) {
      this.activeTextbookJobs.delete(tutorId);
    }
  }

  getActiveTextbookJobCount(tutorId: string): number {
    return this.activeTextbookJobs.get(tutorId)?.size ?? 0;
  }
}
