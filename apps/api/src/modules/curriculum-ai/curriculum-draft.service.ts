import { Injectable, Logger } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { UnitBreakdownItem } from "../course/course.types";

export interface CurriculumDraftRequest {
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
  topic: string;
}

interface ParsedSourceItem {
  heading: string;
  detail?: string;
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

/**
 * 튜터가 입력한 "세부 강의 분야(topic)" 및 참고 자료/목차(`sourceMaterial`)로부터 커리큘럼 초안을 생성한다.
 *
 * - 현재 서버 구현은 실제 외부 LLM API 대신 결정론적 규칙 기반 파서·템플릿 생성기로 동작한다.
 * - `sourceMaterial`이 주어지면 줄바꿈·마크다운 헤딩(`#`)·목록(`-`, `1.`)·구분자(`,`, `->`)를 분석해
 *   단원별 커리큘럼(`unitBreakdown`), `learningGoal`, `expectedOutcome`에 반영한다.
 * - 아무것도 저장하지 않는 순수 조회성 초안 생성이며, 튜터가 검토·수정 후 `POST /tutor/courses`로 제출한다.
 */
@Injectable()
export class CurriculumDraftService {
  private readonly logger = new Logger(CurriculumDraftService.name);

  /** 실제 LLM 연동 전 규칙 기반 생성기 버전 태그 — 응답에 그대로 노출해 투명성을 지킨다. */
  static readonly GENERATOR_VERSION = "rule-based-template-v2";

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

  generateDraft(input: CurriculumDraftRequest): CurriculumDraftResult {
    const topic = input.topic?.trim();
    if (!topic) {
      throw new DomainError("VALIDATION_ERROR", "topic(가르치고 싶은 분야)을 입력해주세요.");
    }

    const parsedItems = this.parseSourceMaterial(input.sourceMaterial);
    const sessionCount = this.resolveSessionCount(input.sessionCount, parsedItems.length);
    const levelLabel = this.levelLabel(input.level);
    const categoryLabel = input.category ? CATEGORY_LABELS[input.category] : undefined;

    const unitBreakdown = this.buildUnitBreakdown(topic, sessionCount, parsedItems);
    const keywordSummary = this.buildKeywordSummary(parsedItems);

    const learningGoal = keywordSummary
      ? `${topic} ${levelLabel} 완성 — ${keywordSummary} 중심 ${sessionCount}단계 실전 커리큘럼`
      : categoryLabel
        ? `[${categoryLabel}] ${topic} ${levelLabel} 완성 — 핵심 개념부터 실전 적용까지 ${sessionCount}단계 학습`
        : `${topic} ${levelLabel} 완성 — 핵심 개념부터 실전 적용까지 ${sessionCount}단계 학습`;

    const expectedOutcome = keywordSummary
      ? `${topic}의 핵심(${keywordSummary})을 이해하고, 강의 자료 기반의 실전 문제·산출물을 독립적으로 완성할 수 있는 상태`
      : `${topic}의 핵심 개념을 스스로 설명하고, 관련 문제·과제를 독립적으로 해결할 수 있는 상태`;

    const totalMinutes = sessionCount * 20;

    this.logger.debug(
      `[CurriculumDraft] topic="${topic}" category=${input.category ?? "-"} sourceItems=${parsedItems.length} level=${levelLabel} sessionCount=${sessionCount} generator=${CurriculumDraftService.GENERATOR_VERSION}`,
    );

    return {
      learningGoal,
      unitBreakdown,
      expectedOutcome,
      totalMinutes,
      curriculumSource: "ai_generated",
      generatorVersion: CurriculumDraftService.GENERATOR_VERSION,
      topic,
    };
  }

  private resolveSessionCount(explicitCount: number | undefined, parsedCount: number): number {
    if (explicitCount !== undefined && explicitCount !== null && !Number.isNaN(explicitCount)) {
      return Math.min(Math.max(Math.trunc(explicitCount), 2), CurriculumDraftService.SESSION_TEMPLATE.length);
    }
    if (parsedCount >= 2) {
      return Math.min(parsedCount, CurriculumDraftService.SESSION_TEMPLATE.length);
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
        .replace(/^(?:\d+[.)]\s*|(?:제?\s*\d+\s*(?:단원|주차|강|장)|week\s*\d+|unit\s*\d+|chapter\s*\d+|session\s*\d+)\s*[:：.)-]?\s*)/i, "")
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
