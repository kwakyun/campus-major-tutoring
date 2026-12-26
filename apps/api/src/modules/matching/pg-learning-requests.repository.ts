import { Injectable, OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DomainError } from "../../common/errors";
import { isUuid, toIsoOrNull, toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type {
  AcquisitionChannel,
  CreateLearningRequestInput,
  LearningRequestRecord,
  LearningRequestsRepositoryPort,
  LearningRequestStatus,
  MatchingFailureReason,
} from "./learning-requests.repository.port";

type LearningRequestRow = {
  id: string;
  learner_id: string;
  goal: string;
  level: string | null;
  deadline: Date | string | null;
  budget_range_json: { min?: number; max?: number } | null;
  total_budget_amount_krw: string | number | null;
  desired_windows_json: unknown;
  life_zone_id: string;
  acquisition_channel: AcquisitionChannel | null;
  status: LearningRequestStatus;
  matching_failure_reason: MatchingFailureReason | null;
  operator_note: string | null;
  created_at: Date | string;
}

function parseDesiredWindows(raw: unknown): { start: string; end: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is { start: string; end: string } =>
        typeof item === "object" && item !== null && "start" in item && "end" in item,
    )
    .map((item) => ({ start: String(item.start), end: String(item.end) }));
}

function rowToRecord(row: LearningRequestRow): LearningRequestRecord {
  return {
    id: row.id,
    learnerId: row.learner_id,
    goal: row.goal,
    level: row.level,
    deadline: toIsoOrNull(row.deadline),
    budgetRange: row.budget_range_json ?? null,
    totalBudgetAmount:
      row.total_budget_amount_krw !== null && row.total_budget_amount_krw !== undefined
        ? Number(row.total_budget_amount_krw)
        : null,
    desiredWindows: parseDesiredWindows(row.desired_windows_json),
    lifeZoneId: row.life_zone_id,
    acquisitionChannel: row.acquisition_channel,
    status: row.status,
    matchingFailureReason: row.matching_failure_reason,
    operatorNote: row.operator_note,
    createdAt: toIsoString(row.created_at),
  };
}

/**
 * 학습 요청(learning_requests) PostgreSQL 어댑터.
 * W1 동결 포트(totalBudgetAmount -> total_budget_amount_krw 포함)를 그대로 구현한다.
 */
@Injectable()
export class PgLearningRequestsRepository
  implements LearningRequestsRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly records = new Map<string, LearningRequestRecord>();

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const { rows } = await this.pool.query<LearningRequestRow>(
      `SELECT id, learner_id, goal, level, deadline, budget_range_json,
              total_budget_amount_krw, desired_windows_json, life_zone_id,
              acquisition_channel, status, matching_failure_reason, operator_note, created_at
         FROM learning_requests
        ORDER BY created_at ASC`,
    );
    this.records.clear();
    for (const row of rows) {
      const rec = rowToRecord(row);
      this.records.set(rec.id, rec);
    }
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.records.clear();
  }

  async create(learnerId: string, input: CreateLearningRequestInput): Promise<LearningRequestRecord> {
    const record: LearningRequestRecord = {
      id: randomUUID(),
      learnerId,
      goal: input.goal,
      level: input.level ?? null,
      deadline: input.deadline ?? null,
      budgetRange: input.budgetRange ?? null,
      totalBudgetAmount: input.totalBudgetAmount ?? null,
      desiredWindows: input.desiredWindows ?? [],
      lifeZoneId: input.lifeZoneId,
      acquisitionChannel: input.acquisitionChannel ?? null,
      status: "open",
      matchingFailureReason: null,
      operatorNote: null,
      createdAt: new Date().toISOString(),
    };
    if (this.pool.isEnabled()) {
      await this.persistCreate(record);
    }
    this.records.set(record.id, record);
    return record;
  }

  async findById(id: string): Promise<LearningRequestRecord | undefined> {
    if (!this.pool.isEnabled() || !isUuid(id)) {
      return this.records.get(id);
    }
    const { rows } = await this.pool.query<LearningRequestRow>(
      `SELECT id, learner_id, goal, level, deadline, budget_range_json,
              total_budget_amount_krw, desired_windows_json, life_zone_id,
              acquisition_channel, status, matching_failure_reason, operator_note, created_at
         FROM learning_requests
        WHERE id = $1
        LIMIT 1`,
      [toPgUuid(id)],
    );
    const row = rows[0];
    if (!row) return undefined;
    const rec = rowToRecord(row);
    this.records.set(rec.id, rec);
    return rec;
  }

  async requireOwnedOrOperator(
    id: string,
    user: { userId: string; roles: string[]; operatorPermissions?: string[] },
  ): Promise<LearningRequestRecord> {
    const record = await this.findById(id);
    if (!record) throw new DomainError("NOT_FOUND", "학습 요청을 찾을 수 없습니다.");

    const isOwner = record.learnerId === user.userId;
    const isOperator =
      user.roles.includes("operator") && user.operatorPermissions?.includes("ops.matching");
    if (!isOwner && !isOperator) {
      throw new DomainError("FORBIDDEN", "본인 또는 매칭 담당 운영자만 조회할 수 있습니다.");
    }
    return record;
  }

  async listByLearner(learnerId: string): Promise<LearningRequestRecord[]> {
    if (!this.pool.isEnabled() || !isUuid(learnerId)) {
      return [...this.records.values()].filter((r) => r.learnerId === learnerId);
    }
    const { rows } = await this.pool.query<LearningRequestRow>(
      `SELECT id, learner_id, goal, level, deadline, budget_range_json,
              total_budget_amount_krw, desired_windows_json, life_zone_id,
              acquisition_channel, status, matching_failure_reason, operator_note, created_at
         FROM learning_requests
        WHERE learner_id = $1
        ORDER BY created_at ASC`,
      [toPgUuid(learnerId)],
    );
    return rows.map(rowToRecord);
  }

  async listForAdmin(status?: string): Promise<LearningRequestRecord[]> {
    if (!this.pool.isEnabled()) {
      const all = [...this.records.values()];
      return status ? all.filter((r) => r.status === status) : all;
    }
    const { rows } = status
      ? await this.pool.query<LearningRequestRow>(
          `SELECT id, learner_id, goal, level, deadline, budget_range_json,
                  total_budget_amount_krw, desired_windows_json, life_zone_id,
                  acquisition_channel, status, matching_failure_reason, operator_note, created_at
             FROM learning_requests
            WHERE status = $1::learning_request_status
            ORDER BY created_at ASC`,
          [status],
        )
      : await this.pool.query<LearningRequestRow>(
          `SELECT id, learner_id, goal, level, deadline, budget_range_json,
                  total_budget_amount_krw, desired_windows_json, life_zone_id,
                  acquisition_channel, status, matching_failure_reason, operator_note, created_at
             FROM learning_requests
            ORDER BY created_at ASC`,
        );
    return rows.map(rowToRecord);
  }

  async withdraw(id: string, learnerId: string): Promise<LearningRequestRecord> {
    const record = await this.findById(id);
    if (!record) throw new DomainError("NOT_FOUND", "학습 요청을 찾을 수 없습니다.");
    if (record.learnerId !== learnerId) {
      throw new DomainError("FORBIDDEN", "본인 학습 요청만 철회할 수 있습니다.");
    }
    record.status = "withdrawn";
    if (this.pool.isEnabled()) {
      await this.persistStatus(record);
    }
    this.records.set(record.id, record);
    return record;
  }

  async assist(
    id: string,
    nextStatus: LearningRequestStatus,
    reason: MatchingFailureReason | null,
    note: string | null,
  ): Promise<LearningRequestRecord> {
    const record = await this.findById(id);
    if (!record) throw new DomainError("NOT_FOUND", "학습 요청을 찾을 수 없습니다.");

    if (nextStatus === "waitlisted" || nextStatus === "expired") {
      if (!reason) {
        throw new DomainError(
          "VALIDATION_ERROR",
          "waitlisted/expired 전이에는 matchingFailureReason이 필요합니다.",
        );
      }
    }
    record.status = nextStatus;
    record.matchingFailureReason = reason;
    record.operatorNote = note;
    if (this.pool.isEnabled()) {
      await this.persistStatus(record);
    }
    this.records.set(record.id, record);
    return record;
  }

  private async persistCreate(record: LearningRequestRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO learning_requests (
         id, learner_id, goal, level, deadline, budget_range_json,
         total_budget_amount_krw, desired_windows_json, life_zone_id,
         acquisition_channel, status, matching_failure_reason, operator_note, created_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6::jsonb,
         $7, $8::jsonb, $9,
         $10::acquisition_channel, $11::learning_request_status, $12, $13, $14
       )`,
      [
        toPgUuid(record.id),
        toPgUuid(record.learnerId),
        record.goal,
        record.level,
        record.deadline,
        record.budgetRange ? JSON.stringify(record.budgetRange) : null,
        record.totalBudgetAmount,
        JSON.stringify(record.desiredWindows),
        toPgUuid(record.lifeZoneId),
        record.acquisitionChannel,
        record.status,
        record.matchingFailureReason,
        record.operatorNote,
        record.createdAt,
      ],
    );
  }

  private async persistStatus(record: LearningRequestRecord): Promise<void> {
    await this.pool.query(
      `UPDATE learning_requests
          SET status = $2::learning_request_status,
              matching_failure_reason = $3,
              operator_note = $4
        WHERE id = $1`,
      [
        toPgUuid(record.id),
        record.status,
        record.matchingFailureReason,
        record.operatorNote,
      ],
    );
  }

  async createAsync(
    learnerId: string,
    input: CreateLearningRequestInput,
  ): Promise<LearningRequestRecord> {
    return this.create(learnerId, input);
  }

  async findByIdAsync(id: string): Promise<LearningRequestRecord | undefined> {
    return this.findById(id);
  }
}
