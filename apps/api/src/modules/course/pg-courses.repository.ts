import { Injectable, OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DomainError } from "../../common/errors";
import { isUuid, toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import { normalizeSearchQuery, SEARCH_WEIGHTS } from "../../common/search/query-normalizer";
import {
  COURSE_STATUS_TRANSITIONS,
  ClassFormat,
  CourseRecord,
  CourseStatus,
  CurriculumSource,
  CurriculumVersionRecord,
  UnitBreakdownItem,
} from "./course.types";
import type {
  CoursesRepositoryPort,
  CreateCourseInput,
  ListPublicCoursesFilter,
  PublicCoursePage,
  UpdateCourseInput,
} from "./courses.repository.port";

type CourseRow = {
  id: string;
  tutor_id: string;
  subject_id: string;
  category: string | null;
  custom_topic: string | null;
  class_format: ClassFormat;
  life_zone_id: string;
  target_audience: string | null;
  prerequisite_level: string | null;
  learning_goal: string;
  unit_breakdown_json: unknown;
  total_minutes: number | null;
  expected_outcome: string | null;
  sample_description: string | null;
  capacity: number | null;
  asking_price_amount: string | number;
  fee_bps: number | null;
  policy_version_id: string | null;
  status: CourseStatus;
  review_reason: string | null;
  curriculum_source: CurriculumSource;
  created_at: Date | string;
  updated_at: Date | string;
}

type CurriculumVersionRow = {
  id: string;
  course_id: string;
  version: number;
  content_snapshot_json: Record<string, unknown>;
  cloned_from_course_id: string | null;
  created_by: string;
  created_at: Date | string;
}

type SubjectRow = {
  id: string;
  name: string;
}

type CampusLifeZoneRow = {
  campus_id: string;
  life_zone_id: string;
}

function parseUnitBreakdown(raw: unknown): UnitBreakdownItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((u): u is UnitBreakdownItem => typeof u === "object" && u !== null && "title" in u)
    .map((u) => ({
      title: String(u.title),
      ...(u.description !== undefined ? { description: String(u.description) } : {}),
    }));
}

function resolveClassFormat(capacity: number, requested?: ClassFormat): ClassFormat {
  if (capacity > 1) return "group";
  return requested === "group" ? "group" : "one_on_one";
}

function rowToCourse(row: CourseRow): CourseRecord {
  const capacity = row.capacity ?? 1;
  return {
    id: row.id,
    tutorId: row.tutor_id,
    subjectId: row.subject_id,
    category: row.category,
    customTopic: row.custom_topic,
    classFormat: resolveClassFormat(capacity, row.class_format),
    lifeZoneId: row.life_zone_id,
    targetAudience: row.target_audience,
    prerequisiteLevel: row.prerequisite_level,
    learningGoal: row.learning_goal,
    unitBreakdown: parseUnitBreakdown(row.unit_breakdown_json),
    totalMinutes: row.total_minutes,
    expectedOutcome: row.expected_outcome,
    sampleDescription: row.sample_description,
    capacity,
    askingPrice: Number(row.asking_price_amount),
    feeBps: row.fee_bps,
    policyVersionId: row.policy_version_id,
    status: row.status,
    reviewReason: row.review_reason,
    curriculumSource: row.curriculum_source ?? "manual",
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function rowToVersion(row: CurriculumVersionRow): CurriculumVersionRecord {
  return {
    id: row.id,
    courseId: row.course_id,
    version: row.version,
    contentSnapshot: row.content_snapshot_json ?? {},
    clonedFromCourseId: row.cloned_from_course_id,
    createdBy: row.created_by,
    createdAt: toIsoString(row.created_at),
  };
}

function scoreCourseForQuery(
  course: CourseRecord,
  expandedTerms: string[],
  subjectName: string,
): number {
  if (expandedTerms.length === 0) return 0;

  const title = course.learningGoal.normalize("NFKC").toLowerCase();
  const customTopic = (course.customTopic ?? "").normalize("NFKC").toLowerCase();
  const subject = subjectName.normalize("NFKC").toLowerCase();
  const description = [
    course.sampleDescription ?? "",
    course.expectedOutcome ?? "",
    course.targetAudience ?? "",
    ...course.unitBreakdown.map((u) => `${u.title} ${u.description ?? ""}`),
  ]
    .join(" ")
    .normalize("NFKC")
    .toLowerCase();
  const category = (course.category ?? "").normalize("NFKC").toLowerCase();

  let score = 0;
  for (const term of expandedTerms) {
    if (title.includes(term)) score += SEARCH_WEIGHTS.title;
    if (customTopic && customTopic.includes(term)) score += SEARCH_WEIGHTS.customTopic;
    if (subject && subject.includes(term)) score += SEARCH_WEIGHTS.subjectName;
    if (description.includes(term)) score += SEARCH_WEIGHTS.description;
    if (category && category.includes(term)) score += SEARCH_WEIGHTS.category;
  }
  return score;
}

/**
 * 수업(courses)·커리큘럼 버전(curriculum_versions) PostgreSQL 어댑터.
 * W1 검색 필터(q·category·classFormat·campusId)와 query-normalizer 가중치 규칙을 PG에서도 동일 재현한다.
 */
@Injectable()
export class PgCoursesRepository
  implements CoursesRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly courses = new Map<string, CourseRecord>();
  private curriculumVersions: CurriculumVersionRecord[] = [];
  private readonly subjectNames = new Map<string, string>();
  private readonly lifeZonesByCampus = new Map<string, Set<string>>();

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const [courseRes, versionRes, subjectRes, campusLzRes] = await Promise.all([
      this.pool.query<CourseRow>(
        `SELECT id, tutor_id, subject_id, category, custom_topic, class_format,
                life_zone_id, target_audience, prerequisite_level, learning_goal,
                unit_breakdown_json, total_minutes, expected_outcome, sample_description,
                capacity, asking_price_amount, fee_bps, policy_version_id, status,
                review_reason, curriculum_source, created_at, updated_at
           FROM courses
          ORDER BY created_at ASC`,
      ),
      this.pool.query<CurriculumVersionRow>(
        `SELECT id, course_id, version, content_snapshot_json,
                cloned_from_course_id, created_by, created_at
           FROM curriculum_versions
          ORDER BY course_id ASC, version ASC`,
      ),
      this.pool.query<SubjectRow>(`SELECT id, name FROM subjects`),
      this.pool.query<CampusLifeZoneRow>(
        `SELECT campus_id, life_zone_id FROM campus_life_zones`,
      ),
    ]);

    this.courses.clear();
    for (const row of courseRes.rows) {
      const rec = rowToCourse(row);
      this.courses.set(rec.id, rec);
    }

    this.curriculumVersions = versionRes.rows.map(rowToVersion);

    this.subjectNames.clear();
    for (const s of subjectRes.rows) {
      this.subjectNames.set(s.id, s.name);
    }

    this.lifeZonesByCampus.clear();
    for (const clz of campusLzRes.rows) {
      let set = this.lifeZonesByCampus.get(clz.campus_id);
      if (!set) {
        set = new Set();
        this.lifeZonesByCampus.set(clz.campus_id, set);
      }
      set.add(clz.life_zone_id);
    }
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.courses.clear();
    this.curriculumVersions = [];
  }

  async create(tutorId: string, input: CreateCourseInput): Promise<CourseRecord> {
    const now = new Date().toISOString();
    const capacity = input.capacity ?? 1;
    const courseId = randomUUID();
    const record: CourseRecord = {
      id: courseId,
      tutorId,
      subjectId: input.subjectId ?? "",
      category: input.category ?? null,
      customTopic: input.customTopic ?? null,
      classFormat: resolveClassFormat(capacity, input.classFormat),
      lifeZoneId: input.lifeZoneId,
      targetAudience: input.targetAudience ?? null,
      prerequisiteLevel: input.prerequisiteLevel ?? null,
      learningGoal: input.learningGoal,
      unitBreakdown: input.unitBreakdown ?? [],
      totalMinutes: input.totalMinutes ?? null,
      expectedOutcome: input.expectedOutcome ?? null,
      sampleDescription: input.sampleDescription ?? null,
      capacity,
      askingPrice: input.askingPrice,
      feeBps: input.feeBps ?? null,
      policyVersionId: input.policyVersionId ?? null,
      status: "draft",
      reviewReason: null,
      curriculumSource: input.curriculumSource ?? "manual",
      createdAt: now,
      updatedAt: now,
    };

    const versionRecord: CurriculumVersionRecord = {
      id: randomUUID(),
      courseId: record.id,
      version: 1,
      contentSnapshot: {
        learningGoal: record.learningGoal,
        unitBreakdown: record.unitBreakdown,
        expectedOutcome: record.expectedOutcome,
      },
      clonedFromCourseId: null,
      createdBy: tutorId,
      createdAt: now,
    };

    if (this.pool.isEnabled()) {
      await this.persistCreate(record, versionRecord);
    }

    this.courses.set(record.id, record);
    this.curriculumVersions.push(versionRecord);
    return record;
  }

  async findById(id: string): Promise<CourseRecord | undefined> {
    if (!this.pool.isEnabled() || !isUuid(id)) {
      return this.courses.get(id);
    }
    const { rows } = await this.pool.query<CourseRow>(
      `SELECT id, tutor_id, subject_id, category, custom_topic, class_format,
              life_zone_id, target_audience, prerequisite_level, learning_goal,
              unit_breakdown_json, total_minutes, expected_outcome, sample_description,
              capacity, asking_price_amount, fee_bps, policy_version_id, status,
              review_reason, curriculum_source, created_at, updated_at
         FROM courses
        WHERE id = $1
        LIMIT 1`,
      [toPgUuid(id)],
    );
    const row = rows[0];
    if (!row) return undefined;
    const rec = rowToCourse(row);
    this.courses.set(rec.id, rec);
    return rec;
  }

  async requireOwned(id: string, tutorId: string): Promise<CourseRecord> {
    const record = await this.findById(id);
    if (!record) throw new DomainError("NOT_FOUND", "수업을 찾을 수 없습니다.");
    if (record.tutorId !== tutorId) {
      throw new DomainError("FORBIDDEN", "본인 소유 수업만 수정할 수 있습니다.");
    }
    return record;
  }

  private filterAndRankPublic(
    allCourses: CourseRecord[],
    filter: ListPublicCoursesFilter,
  ): PublicCoursePage {
    const limit = filter.limit && filter.limit > 0 ? Math.min(filter.limit, 50) : 20;
    let items = allCourses.filter((c) => c.status === "published");

    if (filter.subjectId) items = items.filter((c) => c.subjectId === filter.subjectId);
    if (filter.lifeZoneId) items = items.filter((c) => c.lifeZoneId === filter.lifeZoneId);
    if (filter.category) items = items.filter((c) => c.category === filter.category);
    if (filter.classFormat) items = items.filter((c) => c.classFormat === filter.classFormat);
    if (filter.campusId) {
      const allowedLifeZones = this.lifeZonesByCampus.get(filter.campusId);
      items = allowedLifeZones
        ? items.filter((c) => allowedLifeZones.has(c.lifeZoneId))
        : [];
    }

    const normalized = normalizeSearchQuery(filter.q);
    if (normalized.expandedTerms.length > 0) {
      const scored = items
        .map((course) => ({
          course,
          score: scoreCourseForQuery(
            course,
            normalized.expandedTerms,
            this.subjectNames.get(course.subjectId) ?? "",
          ),
        }))
        .filter((entry) => entry.score > 0);

      scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.course.id.localeCompare(b.course.id);
      });
      items = scored.map((entry) => entry.course);
    } else {
      items.sort((a, b) => a.id.localeCompare(b.id));
    }

    const startIndex = filter.cursor ? items.findIndex((c) => c.id === filter.cursor) + 1 : 0;
    const page = items.slice(startIndex, startIndex + limit);
    const nextCursor = startIndex + limit < items.length ? page[page.length - 1]?.id ?? null : null;

    return { items: page, nextCursor };
  }

  async listPublic(filter: ListPublicCoursesFilter): Promise<PublicCoursePage> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
    return this.filterAndRankPublic([...this.courses.values()], filter);
  }

  async listByTutor(tutorId: string): Promise<CourseRecord[]> {
    if (!this.pool.isEnabled() || !isUuid(tutorId)) {
      return [...this.courses.values()].filter((c) => c.tutorId === tutorId);
    }
    const { rows } = await this.pool.query<CourseRow>(
      `SELECT id, tutor_id, subject_id, category, custom_topic, class_format,
              life_zone_id, target_audience, prerequisite_level, learning_goal,
              unit_breakdown_json, total_minutes, expected_outcome, sample_description,
              capacity, asking_price_amount, fee_bps, policy_version_id, status,
              review_reason, curriculum_source, created_at, updated_at
         FROM courses
        WHERE tutor_id = $1
        ORDER BY created_at ASC`,
      [toPgUuid(tutorId)],
    );
    const items = rows.map(rowToCourse);
    for (const rec of items) {
      this.courses.set(rec.id, rec);
    }
    return items;
  }

  async listAll(status?: CourseStatus): Promise<CourseRecord[]> {
    if (!this.pool.isEnabled()) {
      const all = [...this.courses.values()];
      return status ? all.filter((c) => c.status === status) : all;
    }
    const { rows } = status
      ? await this.pool.query<CourseRow>(
          `SELECT id, tutor_id, subject_id, category, custom_topic, class_format,
                  life_zone_id, target_audience, prerequisite_level, learning_goal,
                  unit_breakdown_json, total_minutes, expected_outcome, sample_description,
                  capacity, asking_price_amount, fee_bps, policy_version_id, status,
                  review_reason, curriculum_source, created_at, updated_at
             FROM courses
            WHERE status = $1::course_status
            ORDER BY created_at ASC`,
          [status],
        )
      : await this.pool.query<CourseRow>(
          `SELECT id, tutor_id, subject_id, category, custom_topic, class_format,
                  life_zone_id, target_audience, prerequisite_level, learning_goal,
                  unit_breakdown_json, total_minutes, expected_outcome, sample_description,
                  capacity, asking_price_amount, fee_bps, policy_version_id, status,
                  review_reason, curriculum_source, created_at, updated_at
             FROM courses
            ORDER BY created_at ASC`,
        );
    const items = rows.map(rowToCourse);
    for (const rec of items) {
      this.courses.set(rec.id, rec);
    }
    return items;
  }

  async adminReview(
    id: string,
    decision: "approve" | "reject",
    reason?: string,
  ): Promise<CourseRecord> {
    const record = await this.findById(id);
    if (!record) {
      throw new DomainError("NOT_FOUND", "수업을 찾을 수 없습니다.");
    }
    if (record.status !== "pending_review") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "심사 대기(pending_review) 상태의 수업만 승인 또는 반려할 수 있습니다.",
      );
    }

    record.status = decision === "approve" ? "published" : "draft";
    record.reviewReason = reason?.trim() || null;
    record.updatedAt = new Date().toISOString();

    if (this.pool.isEnabled()) {
      await this.persistUpdate(record);
    }
    this.courses.set(record.id, record);
    return record;
  }

  async update(id: string, tutorId: string, patch: UpdateCourseInput): Promise<CourseRecord> {
    const record = await this.requireOwned(id, tutorId);

    if (patch.status && patch.status !== record.status) {
      const allowed = COURSE_STATUS_TRANSITIONS[record.status];
      if (!allowed.includes(patch.status)) {
        throw new DomainError(
          "CONDITION_NOT_MET",
          `${record.status} 상태에서 ${patch.status}(으)로 전이할 수 없습니다.`,
        );
      }
      record.status = patch.status;
    }

    if (patch.subjectId !== undefined) record.subjectId = patch.subjectId;
    if (patch.category !== undefined) record.category = patch.category;
    if (patch.customTopic !== undefined) record.customTopic = patch.customTopic;
    if (patch.lifeZoneId !== undefined) record.lifeZoneId = patch.lifeZoneId;
    if (patch.targetAudience !== undefined) record.targetAudience = patch.targetAudience;
    if (patch.prerequisiteLevel !== undefined) record.prerequisiteLevel = patch.prerequisiteLevel;
    if (patch.learningGoal !== undefined) record.learningGoal = patch.learningGoal;
    if (patch.unitBreakdown !== undefined) record.unitBreakdown = patch.unitBreakdown;
    if (patch.totalMinutes !== undefined) record.totalMinutes = patch.totalMinutes;
    if (patch.expectedOutcome !== undefined) record.expectedOutcome = patch.expectedOutcome;
    if (patch.sampleDescription !== undefined) record.sampleDescription = patch.sampleDescription;
    if (patch.capacity !== undefined) {
      const nextCapacity = patch.capacity ?? 1;
      record.capacity = nextCapacity;
      record.classFormat = nextCapacity > 1 ? "group" : "one_on_one";
    } else if (patch.classFormat !== undefined) {
      record.classFormat = patch.classFormat;
      if (patch.classFormat === "one_on_one") {
        record.capacity = 1;
      }
    }
    if (patch.askingPrice !== undefined) record.askingPrice = patch.askingPrice;
    if (patch.feeBps !== undefined) record.feeBps = patch.feeBps;
    if (patch.policyVersionId !== undefined) record.policyVersionId = patch.policyVersionId;

    record.updatedAt = new Date().toISOString();

    if (this.pool.isEnabled()) {
      await this.persistUpdate(record);
    }
    this.courses.set(record.id, record);
    return record;
  }

  async cloneVersion(
    targetCourseId: string,
    tutorId: string,
    clonedFromCourseId: string | null,
  ): Promise<CurriculumVersionRecord> {
    const target = await this.requireOwned(targetCourseId, tutorId);

    let snapshot: Record<string, unknown> = {
      learningGoal: target.learningGoal,
      unitBreakdown: target.unitBreakdown,
      expectedOutcome: target.expectedOutcome,
    };

    if (clonedFromCourseId) {
      const source = await this.requireOwned(clonedFromCourseId, tutorId);
      snapshot = {
        learningGoal: source.learningGoal,
        unitBreakdown: source.unitBreakdown,
        expectedOutcome: source.expectedOutcome,
      };
    }

    let nextVersion: number;
    if (this.pool.isEnabled()) {
      const { rows } = await this.pool.query<{ max_ver: number | string }>(
        `SELECT COALESCE(MAX(version), 0) AS max_ver
           FROM curriculum_versions
          WHERE course_id = $1`,
        [toPgUuid(targetCourseId)],
      );
      nextVersion = Number(rows[0]?.max_ver ?? 0) + 1;
    } else {
      const existingVersions = this.curriculumVersions.filter((v) => v.courseId === targetCourseId);
      nextVersion =
        existingVersions.length > 0 ? Math.max(...existingVersions.map((v) => v.version)) + 1 : 1;
    }

    const record: CurriculumVersionRecord = {
      id: randomUUID(),
      courseId: targetCourseId,
      version: nextVersion,
      contentSnapshot: snapshot,
      clonedFromCourseId,
      createdBy: tutorId,
      createdAt: new Date().toISOString(),
    };

    if (this.pool.isEnabled()) {
      await this.persistVersion(record);
    }
    this.curriculumVersions.push(record);
    return record;
  }

  async listVersions(courseId: string): Promise<CurriculumVersionRecord[]> {
    if (!this.pool.isEnabled() || !isUuid(courseId)) {
      return this.curriculumVersions.filter((v) => v.courseId === courseId);
    }
    const { rows } = await this.pool.query<CurriculumVersionRow>(
      `SELECT id, course_id, version, content_snapshot_json,
              cloned_from_course_id, created_by, created_at
         FROM curriculum_versions
        WHERE course_id = $1
        ORDER BY version ASC`,
      [toPgUuid(courseId)],
    );
    return rows.map(rowToVersion);
  }

  private async persistCreate(
    record: CourseRecord,
    versionRecord: CurriculumVersionRecord,
  ): Promise<void> {
    await this.pool.withTransaction(async () => {
      await this.pool.query(
        `INSERT INTO courses (
           id, tutor_id, subject_id, category, custom_topic, class_format,
           life_zone_id, target_audience, prerequisite_level, learning_goal,
           unit_breakdown_json, total_minutes, expected_outcome, sample_description,
           capacity, asking_price_amount, fee_bps, policy_version_id, status,
           review_reason, curriculum_source, created_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10,
           $11::jsonb, $12, $13, $14,
           $15, $16, $17, $18, $19::course_status,
           $20, $21, $22, $23
         )`,
        [
          toPgUuid(record.id),
          toPgUuid(record.tutorId),
          toPgUuid(record.subjectId),
          record.category ?? null,
          record.customTopic ?? null,
          record.classFormat,
          toPgUuid(record.lifeZoneId),
          record.targetAudience,
          record.prerequisiteLevel,
          record.learningGoal,
          JSON.stringify(record.unitBreakdown),
          record.totalMinutes,
          record.expectedOutcome,
          record.sampleDescription,
          record.capacity,
          record.askingPrice,
          record.feeBps,
          record.policyVersionId && isUuid(record.policyVersionId) ? record.policyVersionId : null,
          record.status,
          record.reviewReason ?? null,
          record.curriculumSource,
          record.createdAt,
          record.updatedAt,
        ],
      );

      await this.persistVersion(versionRecord);
    });
  }

  private async persistUpdate(record: CourseRecord): Promise<void> {
    await this.pool.query(
      `UPDATE courses
          SET subject_id = $2,
              category = $3,
              custom_topic = $4,
              class_format = $5,
              life_zone_id = $6,
              target_audience = $7,
              prerequisite_level = $8,
              learning_goal = $9,
              unit_breakdown_json = $10::jsonb,
              total_minutes = $11,
              expected_outcome = $12,
              sample_description = $13,
              capacity = $14,
              asking_price_amount = $15,
              fee_bps = $16,
              policy_version_id = $17,
              status = $18::course_status,
              review_reason = $19,
              updated_at = $20
        WHERE id = $1`,
      [
        toPgUuid(record.id),
        toPgUuid(record.subjectId),
        record.category ?? null,
        record.customTopic ?? null,
        record.classFormat,
        toPgUuid(record.lifeZoneId),
        record.targetAudience,
        record.prerequisiteLevel,
        record.learningGoal,
        JSON.stringify(record.unitBreakdown),
        record.totalMinutes,
        record.expectedOutcome,
        record.sampleDescription,
        record.capacity,
        record.askingPrice,
        record.feeBps,
        record.policyVersionId && isUuid(record.policyVersionId) ? record.policyVersionId : null,
        record.status,
        record.reviewReason ?? null,
        record.updatedAt,
      ],
    );
  }

  private async persistVersion(version: CurriculumVersionRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO curriculum_versions
         (id, course_id, version, content_snapshot_json, cloned_from_course_id, created_by, created_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
       ON CONFLICT (course_id, version) DO NOTHING`,
      [
        toPgUuid(version.id),
        toPgUuid(version.courseId),
        version.version,
        JSON.stringify(version.contentSnapshot),
        version.clonedFromCourseId ? toPgUuid(version.clonedFromCourseId) : null,
        toPgUuid(version.createdBy),
        version.createdAt,
      ],
    );
  }

  async createAsync(tutorId: string, input: CreateCourseInput): Promise<CourseRecord> {
    return this.create(tutorId, input);
  }

  async findByIdAsync(id: string): Promise<CourseRecord | undefined> {
    return this.findById(id);
  }

  async listPublicAsync(filter: ListPublicCoursesFilter): Promise<PublicCoursePage> {
    return this.listPublic(filter);
  }

  async updateAsync(
    id: string,
    tutorId: string,
    patch: UpdateCourseInput,
  ): Promise<CourseRecord> {
    return this.update(id, tutorId, patch);
  }

  async adminReviewAsync(
    id: string,
    decision: "approve" | "reject",
    reason?: string,
  ): Promise<CourseRecord> {
    return this.adminReview(id, decision, reason);
  }
}
