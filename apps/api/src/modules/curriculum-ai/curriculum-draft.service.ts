import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import {
  AI_DEFAULT_TIMEOUT_MS,
  AI_FALLBACK_GENERATOR_VERSION,
  AI_LLM_GENERATOR_VERSION,
  AI_MODEL_ROUTING,
  AI_PROVIDER,
  type AiProviderPort,
} from "../../common/ports/ai-provider.port";
import { AI_TEXTBOOK_LIMITS } from "../../common/ports/ai-quota.policy";
import {
  AiQuotaService,
  type CurriculumDraftQuotaView,
} from "../ai-studio/quota/ai-quota.service";
import { UnitBreakdownItem } from "../course/course.types";

export interface CurriculumDraftRequest {
  tutorId?: string;
  topic: string;
  category?: string;
  subjectId?: string;
  sourceMaterial?: string;
  level?: string;
  sessionCount?: number;
}

export interface CurriculumDraftResult {
  learningGoal: string;
  unitBreakdown: UnitBreakdownItem[];
  expectedOutcome: string;
  totalMinutes: number;
  curriculumSource: "ai_generated";
  generatorVersion: string;
  label: "AI 초안" | "기본 초안(무료)";
  topic: string;
  quota?: CurriculumDraftQuotaView;
}

interface ParsedSourceItem {
  heading: string;
  detail?: string;
}

interface IntakeContext {
  topic: string;
  category?: string;
  categoryLabel?: string;
  level: string;
  levelLabel: string;
  sessionCount: number;
  sanitizedSourceMaterial: string;
  parsedItems: ParsedSourceItem[];
}

interface DesignStageOutput {
  learningGoal: string;
  expectedOutcome: string;
  totalMinutes: number;
  unitBreakdown: UnitBreakdownItem[];
}

interface UnitContentStageOutput {
  units?: Array<{ title?: string; description?: string; unitTitle?: string; summary?: string }>;
}

const CATEGORY_LABELS: Record<string, string> = {
  it: "IT · 소프트웨어",
  eng: "공학 · 자연과학",
  biz: "경영 · 경제 · 상경",
  hum: "인문 · 사회 · 법학",
  design: "디자인 · 미디어",
  lang: "어학 · 글로벌",
  career: "취업 · 직무 실무",
};

const FORBIDDEN_GUARANTEE_PATTERNS: readonly RegExp[] = [
  /100\s*%\s*합격/i,
  /합격\s*보장/i,
  /무조건\s*A\+/i,
  /성적\s*100\s*%\s*보장/i,
  /취업\s*보장/i,
];

/**
 * 학습자 개인정보(연락처·이메일·학번·주민번호·상담 원문 식별자)를 LLM 프롬프트에서 제거한다.
 */
export function sanitizePromptText(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b/g, "[연락처 제외]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[이메일 제외]")
    .replace(/\b\d{6}[-\s]?[1-4]\d{6}\b/g, "[식별번호 제외]")
    .replace(/(학번|학생번호)\s*[:：]?\s*\d{6,12}/gi, "$1: [제외]")
    .replace(/(학습자|학생)\s*이름\s*[:：]?\s*[^\s,\n]+/gi, "$1 이름: [제외]")
    .trim();
}

/**
 * 튜터 커리큘럼 초안 생성 서비스 (V4 4단계 에이전트 오케스트레이션 + 규칙 기반 폴백).
 *
 * 1) 인테이크(Intake): 입력 검증, PII 제거, sourceMaterial 파싱
 * 2) 설계(Design): AI_MODEL_ROUTING.curriculumDraft(gemini-3.1-flash-lite)로 학습 목표·단원 뼈대 설계
 * 3) 단원 콘텐츠(Unit Content): 단원별 핵심 설명·실습 흐름 보강
 * 4) QC 검증(Quality Control): 스키마·단원 수(2~8)·빈 단원·금칙 과장·환각("확인 필요") 검증
 *
 * - provider 비활성·타임아웃·오류·QC 실패 시 `rule-based-template-v2` + `"기본 초안(무료)"`로 자동 폴백(쿼터 미차감).
 * - 성공한 LLM 생성만 쿼터 1회 차감(`llm-agent-v3`).
 */
@Injectable()
export class CurriculumDraftService {
  private readonly logger = new Logger(CurriculumDraftService.name);

  /** 규칙 기반 폴백 생성기 버전 태그 */
  static readonly GENERATOR_VERSION = AI_FALLBACK_GENERATOR_VERSION;

  private static readonly SESSION_TEMPLATE: Array<{ title: string; description: string }> = [
    {
      title: "핵심 개념 정리",
      description: "꼭 알아야 할 기본 개념과 용어를 정리하고 질의응답으로 이해도를 확인한다.",
    },
    {
      title: "기초 실습·문제풀이",
      description: "정리한 개념을 활용한 기본 예제·문제를 함께 풀며 적용 방법을 익힌다.",
    },
    {
      title: "응용 사례 및 오개념 점검",
      description: "자주 틀리는 부분과 헷갈리는 개념을 짚고, 조금 더 응용된 상황에 적용해본다.",
    },
    {
      title: "심화 실전 문제",
      description: "실제 과제·시험 수준과 유사한 문제를 풀어보며 실전 감각을 키운다.",
    },
    {
      title: "종합 점검",
      description: "배운 내용을 스스로 요약·설명해보고, 남은 취약 부분을 확인한다.",
    },
    {
      title: "추가 심화 주제",
      description: "기본 범위를 넘어선 심화 주제나 관련 응용 사례를 다룬다.",
    },
    {
      title: "프로젝트·과제 적용",
      description: "실제 과제나 프로젝트에 배운 개념을 적용해보고 피드백을 받는다.",
    },
    {
      title: "총정리 및 다음 학습 방향",
      description: "전체 내용을 정리하고, 이후 스스로 학습을 이어갈 방향을 제시한다.",
    },
  ];

  constructor(
    @Optional()
    @Inject(AI_PROVIDER)
    private readonly aiProvider?: AiProviderPort,
    @Optional()
    private readonly quota?: AiQuotaService,
  ) {}

  async generateDraft(input: CurriculumDraftRequest): Promise<CurriculumDraftResult> {
    // Stage 1: 인테이크 (검증 + PII 마스킹 + 참고 자료 파싱)
    const intake = this.runIntakeStage(input);

    // LLM 활성 상태인 경우 쿼터 검증 후 4단계 오케스트레이션 수행
    if (this.aiProvider?.isLive()) {
      if (input.tutorId && this.quota) {
        // 월 한도(20)·하드캡(30)·시간당 제한(5) 초과 시 429 AI_QUOTA_EXCEEDED 즉시 반환(폴백 금지)
        this.quota.assertCanGenerate(input.tutorId, "curriculumDraft");
      }

      const llmResult = await this.tryRunLlmAgentPipeline(intake, input.tutorId);
      if (llmResult) {
        return llmResult;
      }
    }

    // 비활성 / 타임아웃 / 오류 / QC 실패 시 규칙 기반 폴백 (쿼터 미차감)
    return this.buildRuleBasedFallback(intake, input.tutorId);
  }

  private runIntakeStage(input: CurriculumDraftRequest): IntakeContext {
    const topic = sanitizePromptText(input.topic);
    if (!topic) {
      throw new DomainError("VALIDATION_ERROR", "topic(가르치고 싶은 분야)을 입력해주세요.");
    }

    if (
      input.sourceMaterial &&
      input.sourceMaterial.length > AI_TEXTBOOK_LIMITS.maxSourceMaterialChars
    ) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `sourceMaterial은 최대 ${AI_TEXTBOOK_LIMITS.maxSourceMaterialChars.toLocaleString()}자까지 입력할 수 있습니다.`,
      );
    }

    const sanitizedSourceMaterial = sanitizePromptText(input.sourceMaterial);
    const parsedItems = this.parseSourceMaterial(sanitizedSourceMaterial);
    const sessionCount = this.resolveSessionCount(input.sessionCount, parsedItems.length);
    const level = input.level ?? "introductory";
    const levelLabel = this.levelLabel(level);
    const categoryLabel = input.category ? CATEGORY_LABELS[input.category] : undefined;

    return {
      topic,
      category: input.category,
      categoryLabel,
      level,
      levelLabel,
      sessionCount,
      sanitizedSourceMaterial,
      parsedItems,
    };
  }

  private async tryRunLlmAgentPipeline(
    intake: IntakeContext,
    tutorId?: string,
  ): Promise<CurriculumDraftResult | null> {
    if (!this.aiProvider) return null;

    const model = AI_MODEL_ROUTING.curriculumDraft;
    const systemPrompt = [
      "너는 대학 전공 튜터링 커리큘럼 설계 어시스턴트다.",
      "학습자 개인정보(이름·학번·연락처·상담 내용)를 포함하지 마라.",
      "sourceMaterial에 없는 사실·통계·외부 인용을 지어내지 말고, 근거가 부족하면 '확인 필요'로 명시하라.",
      "과대광고(100% 합격, 합격 보장, 무조건 A+) 문구를 금지한다.",
      "반드시 유효한 JSON으로만 응답하라.",
    ].join(" ");

    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalCostKrw = 0;
    let anyCached = false;

    try {
      // Stage 2: 커리큘럼 설계
      const designResponse = await this.aiProvider.generate({
        task: "curriculum_draft",
        model,
        systemPrompt,
        userPrompt: JSON.stringify({
          stage: "design",
          topic: intake.topic,
          category: intake.category,
          level: intake.levelLabel,
          sessionCount: intake.sessionCount,
          hasSourceMaterial: intake.parsedItems.length > 0,
          sourceItems: intake.parsedItems.slice(0, 12),
        }),
        timeoutMs: AI_DEFAULT_TIMEOUT_MS,
      });

      totalInputTokens += designResponse.inputTokens;
      totalOutputTokens += designResponse.outputTokens;
      totalCostKrw += designResponse.estimatedCostKrw;
      anyCached = anyCached || designResponse.cached;

      const design = this.parseJsonObject<DesignStageOutput>(designResponse.text);
      if (!design) {
        throw new Error("CURRICULUM_DESIGN_PARSE_FAILED");
      }

      // Stage 3: 단원별 콘텐츠 보강
      const unitResponse = await this.aiProvider.generate({
        task: "unit_content",
        model,
        systemPrompt,
        userPrompt: JSON.stringify({
          stage: "unit_content",
          topic: intake.topic,
          level: intake.levelLabel,
          sessionCount: intake.sessionCount,
          hasSourceMaterial: intake.parsedItems.length > 0,
          sourceItems: intake.parsedItems.slice(0, 12),
          unitTitles: Array.isArray(design.unitBreakdown)
            ? design.unitBreakdown.map((u) => u.title)
            : [],
        }),
        timeoutMs: AI_DEFAULT_TIMEOUT_MS,
      });

      totalInputTokens += unitResponse.inputTokens;
      totalOutputTokens += unitResponse.outputTokens;
      totalCostKrw += unitResponse.estimatedCostKrw;
      anyCached = anyCached || unitResponse.cached;

      const unitContent = this.parseJsonObject<UnitContentStageOutput>(unitResponse.text);
      const mergedUnits = this.mergeUnitContent(design.unitBreakdown, unitContent);

      // Stage 4: QC 게이트 검증 (스키마 · 단원 수 2~8 · 빈 단원 · 과장 금칙 · 환각 방지)
      const verified = this.runQcStage(
        {
          learningGoal: design.learningGoal,
          expectedOutcome: design.expectedOutcome,
          totalMinutes: design.totalMinutes,
          unitBreakdown: mergedUnits,
        },
        intake,
      );

      if (!verified) {
        throw new Error("CURRICULUM_QC_FAILED");
      }

      // LLM 생성 및 QC 통과 시에만 쿼터 1회 차감
      if (tutorId && this.quota) {
        this.quota.recordUsage({
          tutorId,
          task: "curriculum_draft",
          usageKind: "curriculumDraft",
          modelId: designResponse.modelId,
          inputTokens: totalInputTokens,
          outputTokens: totalOutputTokens,
          estimatedCostKrw: totalCostKrw,
          cached: anyCached,
          succeeded: true,
          billable: true,
        });
      }

      const quota = tutorId && this.quota ? this.quota.getCurriculumDraftQuota(tutorId) : undefined;

      this.logger.debug(
        `[CurriculumDraft:LLM] topic="${intake.topic}" units=${verified.unitBreakdown.length} generator=${AI_LLM_GENERATOR_VERSION}`,
      );

      return {
        learningGoal: verified.learningGoal,
        unitBreakdown: verified.unitBreakdown,
        expectedOutcome: verified.expectedOutcome,
        totalMinutes: verified.totalMinutes,
        curriculumSource: "ai_generated",
        generatorVersion: AI_LLM_GENERATOR_VERSION,
        label: "AI 초안",
        topic: intake.topic,
        ...(quota ? { quota } : {}),
      };
    } catch (err) {
      // 실패·타임아웃·QC 탈락은 쿼터 미차감(billable=false)으로 계측만 남기고 규칙 기반 폴백한다.
      if (tutorId && this.quota) {
        this.quota.recordUsage({
          tutorId,
          task: "curriculum_draft",
          usageKind: "curriculumDraft",
          modelId: model.modelId,
          inputTokens: totalInputTokens,
          outputTokens: totalOutputTokens,
          estimatedCostKrw: totalCostKrw,
          cached: anyCached,
          succeeded: false,
          billable: false,
        });
      }
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `[CurriculumDraft:Fallback] LLM 에이전트 실패로 규칙 기반 초안으로 폴백합니다: ${message}`,
      );
      return null;
    }
  }

  private mergeUnitContent(
    designUnits: UnitBreakdownItem[] | undefined,
    contentOutput: UnitContentStageOutput | null,
  ): UnitBreakdownItem[] {
    const base = Array.isArray(designUnits) ? designUnits : [];
    const enriched = Array.isArray(contentOutput?.units) ? contentOutput.units : [];
    if (enriched.length === 0) return base;

    return base.map((unit, idx) => {
      const detail = enriched[idx];
      const title = (detail?.title ?? detail?.unitTitle ?? unit.title ?? "").trim();
      const description = (detail?.description ?? detail?.summary ?? unit.description ?? "").trim();
      return {
        title: title || unit.title,
        description: description || unit.description,
      };
    });
  }

  private runQcStage(
    candidate: DesignStageOutput,
    intake: IntakeContext,
  ): DesignStageOutput | null {
    const learningGoal = typeof candidate.learningGoal === "string" ? candidate.learningGoal.trim() : "";
    const expectedOutcome =
      typeof candidate.expectedOutcome === "string" ? candidate.expectedOutcome.trim() : "";
    const totalMinutes =
      typeof candidate.totalMinutes === "number" && Number.isFinite(candidate.totalMinutes) && candidate.totalMinutes > 0
        ? Math.trunc(candidate.totalMinutes)
        : intake.sessionCount * 20;

    if (!learningGoal || !expectedOutcome) return null;
    if (!Array.isArray(candidate.unitBreakdown)) return null;
    if (
      candidate.unitBreakdown.length < AI_TEXTBOOK_LIMITS.minUnits ||
      candidate.unitBreakdown.length > AI_TEXTBOOK_LIMITS.maxUnits
    ) {
      return null;
    }

    const sanitizedUnits: UnitBreakdownItem[] = [];
    for (const unit of candidate.unitBreakdown) {
      const title = typeof unit?.title === "string" ? unit.title.trim() : "";
      const description = typeof unit?.description === "string" ? unit.description.trim() : "";
      if (!title || !description) return null;

      // 과장/허위 보장 문구 차단
      if (
        FORBIDDEN_GUARANTEE_PATTERNS.some(
          (re) => re.test(title) || re.test(description),
        )
      ) {
        return null;
      }

      // sourceMaterial에 없는 근거/인용이 포함된 경우 "확인 필요" 표기 강제
      const groundedDescription = this.enforceGroundingMarker(
        description,
        intake.sanitizedSourceMaterial,
      );

      sanitizedUnits.push({
        title,
        description: groundedDescription,
      });
    }

    if (
      FORBIDDEN_GUARANTEE_PATTERNS.some(
        (re) => re.test(learningGoal) || re.test(expectedOutcome),
      )
    ) {
      return null;
    }

    return {
      learningGoal,
      expectedOutcome,
      totalMinutes,
      unitBreakdown: sanitizedUnits,
    };
  }

  private enforceGroundingMarker(text: string, sourceMaterial: string): string {
    if (text.includes("확인 필요")) return text;
    const hasCitationOrStat = /(통계청|논문|연구에 따르면|법률\s*제|\d{1,3}%)/.test(text);
    if (!hasCitationOrStat) return text;
    if (sourceMaterial && sourceMaterial.includes(text.slice(0, 12))) return text;
    return `${text} (근거 확인 필요)`;
  }

  private buildRuleBasedFallback(intake: IntakeContext, tutorId?: string): CurriculumDraftResult {
    const unitBreakdown = this.buildUnitBreakdown(
      intake.topic,
      intake.sessionCount,
      intake.parsedItems,
    );
    const keywordSummary = this.buildKeywordSummary(intake.parsedItems);

    const learningGoal = keywordSummary
      ? `${intake.topic} ${intake.levelLabel} 완성 — ${keywordSummary} 중심 ${intake.sessionCount}단계 실전 커리큘럼`
      : intake.categoryLabel
        ? `[${intake.categoryLabel}] ${intake.topic} ${intake.levelLabel} 완성 — 핵심 개념부터 실전 적용까지 ${intake.sessionCount}단계 학습`
        : `${intake.topic} ${intake.levelLabel} 완성 — 핵심 개념부터 실전 적용까지 ${intake.sessionCount}단계 학습`;

    const expectedOutcome = keywordSummary
      ? `${intake.topic}의 핵심(${keywordSummary})을 이해하고, 강의 자료 기반의 실전 문제·산출물을 독립적으로 완성할 수 있는 상태`
      : `${intake.topic}의 핵심 개념을 스스로 설명하고, 관련 문제·과제를 독립적으로 해결할 수 있는 상태`;

    const totalMinutes = intake.sessionCount * 20;
    const quota = tutorId && this.quota ? this.quota.getCurriculumDraftQuota(tutorId) : undefined;

    this.logger.debug(
      `[CurriculumDraft] topic="${intake.topic}" category=${intake.category ?? "-"} sourceItems=${intake.parsedItems.length} level=${intake.levelLabel} sessionCount=${intake.sessionCount} generator=${CurriculumDraftService.GENERATOR_VERSION}`,
    );

    return {
      learningGoal,
      unitBreakdown,
      expectedOutcome,
      totalMinutes,
      curriculumSource: "ai_generated",
      generatorVersion: CurriculumDraftService.GENERATOR_VERSION,
      label: "기본 초안(무료)",
      topic: intake.topic,
      ...(quota ? { quota } : {}),
    };
  }

  private parseJsonObject<T>(raw: string): T | null {
    try {
      const cleaned = raw
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
      const parsed = JSON.parse(cleaned) as T;
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  private resolveSessionCount(explicitCount: number | undefined, parsedCount: number): number {
    if (explicitCount !== undefined && explicitCount !== null && !Number.isNaN(explicitCount)) {
      return Math.min(
        Math.max(Math.trunc(explicitCount), AI_TEXTBOOK_LIMITS.minUnits),
        AI_TEXTBOOK_LIMITS.maxUnits,
      );
    }
    if (parsedCount >= AI_TEXTBOOK_LIMITS.minUnits) {
      return Math.min(parsedCount, AI_TEXTBOOK_LIMITS.maxUnits);
    }
    return 4;
  }

  private levelLabel(level?: string): string {
    switch (level) {
      case "introductory":
      case "beginner":
      case "입문":
      case "기초":
        return "입문";
      case "intermediate":
      case "중급":
        return "중급";
      case "advanced":
      case "심화":
        return "심화";
      case "exam_prep":
      case "시험대비":
      case "자격대비":
        return "전공/자격 대비";
      case "career_prep":
        return "직무·실무 대비";
      default:
        return "기초";
    }
  }

  private parseSourceMaterial(sourceMaterial?: string): ParsedSourceItem[] {
    const raw = sourceMaterial?.trim();
    if (!raw) return [];

    const rawLines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !/^[-=_*`]{3,}$/.test(line));

    let segments = rawLines;
    if (rawLines.length === 1) {
      const splitSingle = rawLines[0]
        .split(/\s*(?:,|;|\||->|→)\s*/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      if (splitSingle.length >= 2) {
        segments = splitSingle;
      }
    }

    const items: ParsedSourceItem[] = [];
    for (const seg of segments) {
      const cleaned = seg
        .replace(/^#+\s*/, "")
        .replace(/^[-*•·]\s+/, "")
        .replace(
          /^(?:\d+[.)]\s*|(?:제?\s*\d+\s*(?:단원|주차|강|장)|week\s*\d+|unit\s*\d+|chapter\s*\d+|session\s*\d+)\s*[:：.)-]?\s*)/i,
          "",
        )
        .trim();

      if (!cleaned) continue;

      const splitColon = cleaned.match(/^([^:：—–-]{2,42}?)\s*(?::|：|—|–|\s-\s)\s*(.+)$/);
      if (splitColon) {
        items.push({
          heading: splitColon[1].trim(),
          detail: splitColon[2].trim(),
        });
      } else {
        items.push({ heading: cleaned });
      }
    }

    return items;
  }

  private buildKeywordSummary(items: ParsedSourceItem[]): string {
    if (items.length === 0) return "";
    const keywords = items
      .slice(0, 3)
      .map((item) => item.heading.slice(0, 24))
      .filter((k) => k.length > 0);
    return keywords.join(" · ");
  }

  private buildUnitBreakdown(
    topic: string,
    sessionCount: number,
    parsedItems: ParsedSourceItem[],
  ): UnitBreakdownItem[] {
    if (parsedItems.length === 0) {
      return CurriculumDraftService.SESSION_TEMPLATE.slice(0, sessionCount).map((item, idx) => ({
        title: `${idx + 1}단원: ${topic} ${item.title}`,
        description: item.description,
      }));
    }

    const units: UnitBreakdownItem[] = [];
    for (let idx = 0; idx < sessionCount; idx += 1) {
      const template = CurriculumDraftService.SESSION_TEMPLATE[idx];
      const mapped = parsedItems[idx];

      if (mapped) {
        const extraItems =
          idx === sessionCount - 1 && parsedItems.length > sessionCount
            ? parsedItems.slice(sessionCount).map((extra) => extra.heading)
            : [];

        const detailParts = [
          mapped.detail
            ? mapped.detail
            : `${topic}의 '${mapped.heading}' 핵심 내용을 이해하고 예제·실습으로 점검한다.`,
        ];
        if (extraItems.length > 0) {
          detailParts.push(`추가 연계 주제: ${extraItems.join(", ")}`);
        }

        units.push({
          title: `${idx + 1}단원: ${mapped.heading}`,
          description: detailParts.join(" "),
        });
      } else {
        const anchor = parsedItems[idx % parsedItems.length].heading;
        units.push({
          title: `${idx + 1}단원: ${anchor} — ${template.title}`,
          description: `${anchor} 내용을 바탕으로 ${template.description}`,
        });
      }
    }

    return units;
  }
}
