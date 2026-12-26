import { Inject, Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { DomainError } from "../../../common/errors";
import {
  AI_DEFAULT_TIMEOUT_MS,
  AI_FALLBACK_GENERATOR_VERSION,
  AI_LLM_GENERATOR_VERSION,
  AI_MODEL_ROUTING,
  AI_PROVIDER,
  type AiProviderPort,
} from "../../../common/ports/ai-provider.port";
import { AI_TEXTBOOK_LIMITS } from "../../../common/ports/ai-quota.policy";
import {
  PDF_RENDERER,
  type PdfRendererPort,
  type PdfSectionInput,
} from "../../../common/ports/pdf-renderer.port";
import type { SessionUser } from "../../auth/session-user";
import { CourseService } from "../../course/course.service";
import type { CourseRecord } from "../../course/course.types";
import type {
  TextbookPdfGeneratorPort,
  TextbookPdfRequest,
  TextbookPdfResult,
} from "../../curriculum-ai/textbook-pdf.port";
import { SubscriptionService } from "../../subscription/subscription.service";
import { AiQuotaService } from "../quota/ai-quota.service";
import {
  TextbookExportRepository,
  type TextbookExportRecord,
  type TextbookExportStatus,
  type TextbookExportView,
} from "./textbook-export.repository";

export interface CreateTextbookPdfInput {
  unitCount?: number;
  level?: string;
  sourceMaterial?: string;
}

interface LlmTextbookSectionsResponse {
  sections?: PdfSectionInput[];
}

function sanitizeTextbookText(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b/g, "[연락처 제외]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[이메일 제외]")
    .replace(/\b\d{6}[-\s]?[1-4]\d{6}\b/g, "[식별번호 제외]")
    .replace(/(학번|학생번호)\s*[:：]?\s*\d{6,12}/gi, "$1: [제외]")
    .trim();
}

/**
 * V4 교재 PDF 파이프라인 서비스.
 * - 상태 전이: queued -> rendering -> qc_passed -> ready | qc_failed | failed
 * - Pro 게이트, 소유 튜터 검증, sourceMaterial 20,000자, 단원 2~8, 동시 잡 1개, 월 쿼터 2권(하드캡 3권)
 */
@Injectable()
export class TextbookPdfService implements TextbookPdfGeneratorPort {
  private readonly logger = new Logger(TextbookPdfService.name);

  constructor(
    private readonly courses: CourseService,
    private readonly subscriptions: SubscriptionService,
    private readonly quota: AiQuotaService,
    private readonly exportsRepo: TextbookExportRepository,
    @Inject(AI_PROVIDER)
    private readonly aiProvider: AiProviderPort,
    @Inject(PDF_RENDERER)
    private readonly pdfRenderer: PdfRendererPort,
  ) {}

  async createExport(
    user: SessionUser,
    courseId: string,
    body: CreateTextbookPdfInput = {},
  ): Promise<TextbookExportView> {
    if (!user.roles.includes("tutor")) {
      throw new DomainError("FORBIDDEN", "tutor 역할이 필요합니다.");
    }
    await this.subscriptions.requireProPlan(user.userId);

    const course = await this.courses.findById(courseId);
    if (!course) {
      throw new DomainError("NOT_FOUND", "수업을 찾을 수 없습니다.");
    }
    if (course.tutorId !== user.userId) {
      throw new DomainError("FORBIDDEN", "본인 소유 수업의 교재만 생성할 수 있습니다.");
    }

    if (body.unitCount !== undefined && body.unitCount !== null) {
      if (
        typeof body.unitCount !== "number" ||
        !Number.isInteger(body.unitCount) ||
        body.unitCount < AI_TEXTBOOK_LIMITS.minUnits ||
        body.unitCount > AI_TEXTBOOK_LIMITS.maxUnits
      ) {
        throw new DomainError(
          "VALIDATION_ERROR",
          `unitCount는 ${AI_TEXTBOOK_LIMITS.minUnits} 이상 ${AI_TEXTBOOK_LIMITS.maxUnits} 이하의 정수여야 합니다.`,
        );
      }
    }

    if (
      body.sourceMaterial !== undefined &&
      body.sourceMaterial !== null &&
      body.sourceMaterial.length > AI_TEXTBOOK_LIMITS.maxSourceMaterialChars
    ) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `sourceMaterial은 최대 ${AI_TEXTBOOK_LIMITS.maxSourceMaterialChars.toLocaleString()}자까지 입력할 수 있습니다.`,
      );
    }

    const exportId = `tbx-${randomUUID()}`;

    // 1) 동시 잡 1개 제한 (409 CONDITION_NOT_MET)
    this.quota.acquireTextbookJobSlot(user.userId, exportId);

    try {
      // 2) 월간/하드캡 쿼터 검증 (LLM 활성 모드 시 429 AI_QUOTA_EXCEEDED)
      if (this.aiProvider.isLive()) {
        this.quota.assertCanGenerate(user.userId, "textbook");
      }

      const now = new Date().toISOString();
      let record: TextbookExportRecord = this.exportsRepo.save({
        exportId,
        courseId: course.id,
        tutorId: user.userId,
        status: "queued",
        pageCount: null,
        fileName: null,
        engineVersion: null,
        downloadUrl: null,
        qcReport: null,
        storageKey: null,
        byteLength: null,
        createdAt: now,
        updatedAt: now,
        statusHistory: ["queued"],
      });

      // queued -> rendering
      record = this.transitionStatus(record, "rendering");

      const targetUnitCount = this.resolveUnitCount(body.unitCount, course.unitBreakdown.length);
      const sanitizedSource = sanitizeTextbookText(body.sourceMaterial);
      const { sections, generatorVersion, llmUsage } = await this.generateTextbookSections(
        course,
        targetUnitCount,
        body.level ?? course.prerequisiteLevel ?? "기초",
        sanitizedSource,
      );

      const renderResult = await this.pdfRenderer.render({
        exportId,
        courseId: course.id,
        title: course.customTopic?.trim() || course.learningGoal,
        subtitle: course.learningGoal,
        sections,
        meta: {
          generatorVersion,
          createdAt: now,
          label: "AI 초안",
        },
      });

      const finalStatus = renderResult.status;
      if (finalStatus === "ready") {
        // queued -> rendering -> qc_passed -> ready
        record = this.transitionStatus(record, "qc_passed");
      }

      const updatedAt = new Date().toISOString();
      const downloadUrl =
        finalStatus === "ready"
          ? `/tutor/courses/${course.id}/textbook-pdf/${exportId}/download`
          : null;

      record = this.exportsRepo.save({
        ...record,
        status: finalStatus,
        pageCount: renderResult.pageCount,
        fileName: renderResult.fileName,
        engineVersion: renderResult.engineVersion,
        downloadUrl,
        qcReport: renderResult.qc,
        storageKey: renderResult.storageKey,
        byteLength: renderResult.byteLength,
        failureReason: renderResult.failureReason,
        updatedAt,
        statusHistory: [...record.statusHistory, finalStatus],
      });

      // 성공한 LLM 생성(QC 통과: ready 또는 qc_passed)에만 교재 쿼터 1권 차감
      if (llmUsage) {
        const succeeded = finalStatus === "ready" || finalStatus === "qc_passed";
        this.quota.recordUsage({
          tutorId: user.userId,
          task: "unit_content",
          usageKind: "textbook",
          modelId: llmUsage.modelId,
          inputTokens: llmUsage.inputTokens,
          outputTokens: llmUsage.outputTokens,
          estimatedCostKrw: llmUsage.estimatedCostKrw,
          cached: llmUsage.cached,
          succeeded,
          billable: succeeded,
        });
      }

      return this.exportsRepo.toPublicView(record);
    } finally {
      this.quota.releaseTextbookJobSlot(user.userId, exportId);
    }
  }

  async getExport(
    user: SessionUser,
    courseId: string,
    exportId: string,
  ): Promise<TextbookExportView> {
    const record = await this.requireOwnedExport(user, courseId, exportId);
    return this.exportsRepo.toPublicView(record);
  }

  getExportInternal(exportId: string): TextbookExportRecord | undefined {
    return this.exportsRepo.findById(exportId);
  }

  async getDownloadFile(
    user: SessionUser,
    courseId: string,
    exportId: string,
  ): Promise<{ buffer: Buffer; fileName: string }> {
    const record = await this.requireOwnedExport(user, courseId, exportId);
    if (record.status !== "ready" || !record.storageKey || !existsSync(record.storageKey)) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        `교재 PDF가 다운로드 가능한 상태(ready)가 아닙니다(현재 상태: ${record.status}${record.failureReason ? `, 사유: ${record.failureReason}` : ""}).`,
      );
    }

    const buffer = readFileSync(record.storageKey);
    const fileName = record.fileName || `${exportId}.pdf`;
    return { buffer, fileName };
  }

  /** 기존 M7 TextbookPdfGeneratorPort 호환 메서드 */
  generatePdfOutline(input: TextbookPdfRequest): TextbookPdfResult {
    const units =
      input.unitBreakdown.length >= AI_TEXTBOOK_LIMITS.minUnits
        ? input.unitBreakdown.slice(0, AI_TEXTBOOK_LIMITS.maxUnits)
        : [
            { title: "1단원: 핵심 개념 정리", description: input.learningGoal },
            { title: "2단원: 실전 적용 및 점검", description: input.expectedOutcome ?? "실습 점검" },
          ];

    const exportId = `tbx-outline-${randomUUID().slice(0, 8)}`;
    return {
      exportId,
      courseId: input.courseId,
      status: "queued",
      fileName: `${exportId}.pdf`,
      pageCountEstimate: units.length + 1,
      sections: units.map((u) => ({
        unitTitle: u.title,
        summary: u.description ?? `${u.title} 핵심 개념 정리`,
        practicePrompt: `${u.title} 핵심 예제 풀이`,
      })),
      downloadUrl: null,
      generatedAt: new Date().toISOString(),
      engineVersion: this.pdfRenderer.engine,
    };
  }

  private async requireOwnedExport(
    user: SessionUser,
    courseId: string,
    exportId: string,
  ): Promise<TextbookExportRecord> {
    if (!user.roles.includes("tutor")) {
      throw new DomainError("FORBIDDEN", "tutor 역할이 필요합니다.");
    }

    const course = await this.courses.findById(courseId);
    if (!course) {
      throw new DomainError("NOT_FOUND", "수업을 찾을 수 없습니다.");
    }
    if (course.tutorId !== user.userId) {
      throw new DomainError("FORBIDDEN", "본인 소유 수업의 교재만 조회할 수 있습니다.");
    }

    const record = this.exportsRepo.findById(exportId);
    if (!record || record.courseId !== courseId) {
      throw new DomainError("NOT_FOUND", "교재 내보내기 작업을 찾을 수 없습니다.");
    }
    return record;
  }

  private transitionStatus(
    record: TextbookExportRecord,
    next: TextbookExportStatus,
  ): TextbookExportRecord {
    return this.exportsRepo.save({
      ...record,
      status: next,
      updatedAt: new Date().toISOString(),
      statusHistory: [...record.statusHistory, next],
    });
  }

  private resolveUnitCount(requested: number | undefined, existingCount: number): number {
    if (requested !== undefined) {
      return Math.min(Math.max(requested, AI_TEXTBOOK_LIMITS.minUnits), AI_TEXTBOOK_LIMITS.maxUnits);
    }
    if (existingCount >= AI_TEXTBOOK_LIMITS.minUnits) {
      return Math.min(existingCount, AI_TEXTBOOK_LIMITS.maxUnits);
    }
    return 4;
  }

  private async generateTextbookSections(
    course: CourseRecord,
    unitCount: number,
    level: string,
    sanitizedSource: string,
  ): Promise<{
    sections: PdfSectionInput[];
    generatorVersion: string;
    llmUsage: {
      modelId: string;
      inputTokens: number;
      outputTokens: number;
      estimatedCostKrw: number;
      cached: boolean;
    } | null;
  }> {
    const unitTitles = course.unitBreakdown.slice(0, unitCount).map((u) => u.title);
    const courseTitle = course.customTopic?.trim() || course.learningGoal;

    if (this.aiProvider.isLive()) {
      try {
        const model = AI_MODEL_ROUTING.textbook;
        const result = await this.aiProvider.generate({
          task: "unit_content",
          model,
          systemPrompt: [
            "너는 대학 전공 튜터링 PDF 교재 작성 어시스턴트다.",
            "학습자 개인정보를 포함하지 말고, 참고 자료에 없는 근거는 '확인 필요'로 명시하라.",
            "허위·과장 문구(100% 합격, 합격 보장 등)를 절대 작성하지 마라.",
            "반드시 JSON 형식으로 sections 배열을 반환하라.",
          ].join(" "),
          userPrompt: JSON.stringify({
            courseTitle,
            topic: courseTitle,
            level,
            sessionCount: unitCount,
            unitTitles,
            hasSourceMaterial: sanitizedSource.length > 0,
            sourceItems: course.unitBreakdown.slice(0, unitCount).map((u) => ({
              heading: u.title,
              detail: u.description,
            })),
          }),
          timeoutMs: AI_DEFAULT_TIMEOUT_MS,
        });

        const parsed = this.tryParseSections(result.text);
        if (parsed && parsed.length >= AI_TEXTBOOK_LIMITS.minUnits) {
          return {
            sections: parsed.slice(0, AI_TEXTBOOK_LIMITS.maxUnits),
            generatorVersion: AI_LLM_GENERATOR_VERSION,
            llmUsage: {
              modelId: result.modelId,
              inputTokens: result.inputTokens,
              outputTokens: result.outputTokens,
              estimatedCostKrw: result.estimatedCostKrw,
              cached: result.cached,
            },
          };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[TextbookPdfService] LLM 교재 생성 실패로 규칙 기반 섹션 생성으로 폴백합니다: ${msg}`,
        );
      }
    }

    return {
      sections: this.buildFallbackSections(course, unitCount, sanitizedSource),
      generatorVersion: AI_FALLBACK_GENERATOR_VERSION,
      llmUsage: null,
    };
  }

  private tryParseSections(raw: string): PdfSectionInput[] | null {
    try {
      const cleaned = raw
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
      const parsed = JSON.parse(cleaned) as LlmTextbookSectionsResponse;
      if (!Array.isArray(parsed?.sections)) return null;
      return parsed.sections.map((sec, idx) => ({
        order: typeof sec.order === "number" ? sec.order : idx + 1,
        unitTitle: String(sec.unitTitle ?? `${idx + 1}단원`),
        lectureNotes: Array.isArray(sec.lectureNotes) ? sec.lectureNotes.map(String) : [],
        practice: Array.isArray(sec.practice)
          ? sec.practice.map((p) => ({
              prompt: String(p.prompt ?? ""),
              solution: String(p.solution ?? ""),
            }))
          : [],
        qa: Array.isArray(sec.qa)
          ? sec.qa.map((q) => ({
              question: String(q.question ?? ""),
              answer: String(q.answer ?? ""),
            }))
          : [],
        summary: String(sec.summary ?? ""),
      }));
    } catch {
      return null;
    }
  }

  private buildFallbackSections(
    course: CourseRecord,
    unitCount: number,
    sanitizedSource: string,
  ): PdfSectionInput[] {
    const topic = course.customTopic?.trim() || course.learningGoal;
    const groundingLabel = sanitizedSource ? "제공 자료 기반 정리" : "세부 근거 확인 필요";

    return Array.from({ length: unitCount }, (_, idx) => {
      const unit = course.unitBreakdown[idx];
      const unitTitle = unit?.title?.trim() || `${idx + 1}단원: ${topic} 핵심 단계 ${idx + 1}`;
      const detail = unit?.description?.trim() || `${topic}의 핵심 개념과 적용 예제를 정리한다.`;

      return {
        order: idx + 1,
        unitTitle,
        lectureNotes: [
          `${unitTitle} 핵심 개념 및 용어 정리 (${groundingLabel})`,
          detail,
          `실전 과제·시험 적용 시 자주 틀리는 조건 점검`,
        ],
        practice: [
          {
            prompt: `${unitTitle}에서 다룬 핵심 개념을 자신의 언어로 정리하고 기본 예제를 풀이하세요.`,
            solution: `문제의 조건을 먼저 식별한 뒤 단계별 풀이 절차를 검증합니다(${groundingLabel}).`,
          },
        ],
        qa: [
          {
            question: `${unitTitle} 학습 전 미리 확인해야 할 선수 개념은 무엇인가요?`,
            answer: `앞선 기본 용어와 예제 풀이 순서를 먼저 확인하면 이해 속도가 높아집니다.`,
          },
        ],
        summary: `${unitTitle} 핵심 원리·실습 과제·자주 묻는 질문 정리 (${groundingLabel}).`,
      };
    });
  }
}
