import type {
  AiGenerateRequest,
  AiGenerateResult,
  AiProviderMode,
  AiProviderPort,
} from "../../../common/ports/ai-provider.port";
import { assertAllowedAiModel, estimateTokenCount } from "./ai-provider.utils";

interface StubPromptContext {
  topic?: string;
  level?: string;
  category?: string;
  sessionCount?: number;
  sourceItems?: Array<{ heading: string; detail?: string }>;
  hasSourceMaterial?: boolean;
  unitTitles?: string[];
  courseTitle?: string;
  keywords?: string[];
}

function tryParsePromptContext(userPrompt: string): StubPromptContext {
  try {
    const parsed = JSON.parse(userPrompt) as StubPromptContext;
    if (parsed && typeof parsed === "object") {
      return parsed;
    }
  } catch {
    // 비-JSON 프롬프트는 아래 기본값으로 안전하게 처리한다.
  }
  return {};
}

/**
 * 테스트·개발용 결정론적 Stub AI 프로바이더.
 * 외부 네트워크 호출 0, 비용 0원, 가짜 토큰 수를 계측하여 반환한다.
 */
export class StubAiProvider implements AiProviderPort {
  readonly mode: AiProviderMode = "stub";

  isLive(): boolean {
    return true;
  }

  async generate(request: AiGenerateRequest): Promise<AiGenerateResult> {
    assertAllowedAiModel(request.model);

    const ctx = tryParsePromptContext(request.userPrompt);
    let payload: unknown;

    switch (request.task) {
      case "curriculum_draft":
        payload = this.buildCurriculumDesign(ctx);
        break;
      case "unit_content":
        payload = this.buildUnitContent(ctx);
        break;
      case "textbook_qc_review":
        payload = {
          passed: true,
          warnings: [],
          errors: [],
        };
        break;
      case "demand_cluster_label": {
        const terms = ctx.keywords && ctx.keywords.length > 0 ? ctx.keywords.slice(0, 2) : ["전공"];
        payload = {
          label: `${terms.join(" · ")} 집중 수요`,
        };
        break;
      }
      default:
        payload = { ok: true };
    }

    const text = JSON.stringify(payload);
    const inputTokens = estimateTokenCount(`${request.systemPrompt}\n${request.userPrompt}`);
    const outputTokens = estimateTokenCount(text);

    return {
      text,
      modelId: request.model.modelId,
      inputTokens,
      outputTokens,
      estimatedCostKrw: 0,
      cached: Boolean(request.promptCacheKey),
      provider: "stub",
    };
  }

  private buildCurriculumDesign(ctx: StubPromptContext) {
    const topic = ctx.topic?.trim() || "전공 핵심 주제";
    const level = ctx.level?.trim() || "기초";
    const count = Math.min(Math.max(Math.trunc(ctx.sessionCount ?? 4), 2), 8);
    const sourceItems = ctx.sourceItems ?? [];
    const hasSource = Boolean(ctx.hasSourceMaterial && sourceItems.length > 0);

    const units = Array.from({ length: count }, (_, idx) => {
      const item = sourceItems[idx];
      if (item) {
        return {
          title: `${idx + 1}단원: ${item.heading}`,
          description: item.detail
            ? `${item.detail} (제공 자료 근거 기반 실습)`
            : `${topic}의 '${item.heading}' 핵심 개념을 정리하고 예제로 확인한다.`,
        };
      }
      const suffix = idx === 0 ? "핵심 개념 구조화" : idx === count - 1 ? "종합 점검 및 피드백" : `단계별 실습 ${idx}`;
      return {
        title: `${idx + 1}단원: ${topic} ${suffix}`,
        description: hasSource
          ? `제공된 목차를 확장하여 ${topic} ${suffix}을 수행한다. 추가 참고 사례는 확인 필요.`
          : `${topic} ${suffix} 핵심 학습 진행 (세부 출처·예제 근거: 확인 필요).`,
      };
    });

    return {
      learningGoal: `${topic} ${level} 완성 — ${count}단계 AI 구조화 커리큘럼`,
      expectedOutcome: hasSource
        ? `제공 자료의 핵심 항목을 바탕으로 ${topic} 실습 산출물을 스스로 완성할 수 있다.`
        : `${topic}의 핵심 개념을 설명하고 기본 과제를 독립적으로 해결할 수 있다(세부 평가 기준 확인 필요).`,
      totalMinutes: count * 20,
      unitBreakdown: units,
    };
  }

  private buildUnitContent(ctx: StubPromptContext) {
    const topic = ctx.topic?.trim() || ctx.courseTitle?.trim() || "전공 핵심 주제";
    const count = Math.min(Math.max(Math.trunc(ctx.sessionCount ?? ctx.unitTitles?.length ?? 4), 2), 8);
    const sourceItems = ctx.sourceItems ?? [];
    const hasSource = Boolean(ctx.hasSourceMaterial && sourceItems.length > 0);

    const units = Array.from({ length: count }, (_, idx) => {
      const baseTitle =
        ctx.unitTitles?.[idx]?.trim() ||
        sourceItems[idx]?.heading ||
        `${idx + 1}단원: ${topic} 핵심 주제 ${idx + 1}`;
      const normalizedTitle = baseTitle.includes("단원") ? baseTitle : `${idx + 1}단원: ${baseTitle}`;
      const detail = sourceItems[idx]?.detail;
      const groundingNote = hasSource ? "제공 자료 기준 정리" : "세부 근거 확인 필요";

      return {
        order: idx + 1,
        title: normalizedTitle,
        description: detail
          ? `${detail} — 개념 정리 후 대표 예제 풀이로 이해도를 점검한다.`
          : `${normalizedTitle}의 핵심 원리를 정리하고 적용 예제를 실습한다(${groundingNote}).`,
        unitTitle: normalizedTitle,
        lectureNotes: [
          `${normalizedTitle} 핵심 정의와 전제 조건 (${groundingNote})`,
          `자주 발생하는 오개념과 단계별 풀이 절차`,
          `전공 과제 및 실전 문제 적용 포인트`,
        ],
        practice: [
          {
            prompt: `${normalizedTitle}의 핵심 원리를 요약하고 대표 예제 1문항을 풀이하세요.`,
            solution: `핵심 정의를 먼저 세운 뒤 조건별로 분해하여 단계적으로 검증합니다(${groundingNote}).`,
          },
        ],
        qa: [
          {
            question: `${normalizedTitle}에서 가장 자주 틀리는 지점은 무엇인가요?`,
            answer: `전제 조건을 생략하고 공식만 대입할 때 오류가 발생하므로 조건 확인 순서를 습관화해야 합니다.`,
          },
        ],
        summary: `${normalizedTitle} 핵심 개념·실습·오개념 점검 요약 (${groundingNote}).`,
      };
    });

    return {
      units,
      sections: units.map((u) => ({
        order: u.order,
        unitTitle: u.unitTitle,
        lectureNotes: u.lectureNotes,
        practice: u.practice,
        qa: u.qa,
        summary: u.summary,
      })),
    };
  }
}
