import { Injectable } from "@nestjs/common";
import { AI_TEXTBOOK_LIMITS } from "../../../common/ports/ai-quota.policy";
import type { PdfQcReport, PdfRenderRequest } from "../../../common/ports/pdf-renderer.port";

const FORBIDDEN_PHRASE_PATTERNS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /100\s*%\s*합격/i, label: "100% 합격" },
  { pattern: /합격\s*보장/i, label: "합격 보장" },
  { pattern: /무조건\s*A\+/i, label: "무조건 A+" },
  { pattern: /성적\s*100\s*%\s*보장/i, label: "성적 100% 보장" },
  { pattern: /취업\s*보장/i, label: "취업 보장" },
  { pattern: /전원\s*합격/i, label: "전원 합격" },
];

const UNGROUNDED_CITATION_PATTERN = /(통계청|논문에\s*따르면|연구에\s*따르면|법률\s*제\s*\d+조|공식\s*조사\s*결과)/i;

const MAX_SECTION_CHARS = 3200;
const MAX_LECTURE_NOTES_PER_PAGE = 8;

/**
 * 교재 PDF 렌더링 전 품질·안전 게이트(QC).
 * 검사 항목:
 * 1) 스키마 필수 필드 및 'AI 초안' 라벨
 * 2) 단원 수(2~8단원)
 * 3) 근거 인용 누락(sourceMaterial 없는 인용/통계 단정)
 * 4) 금칙어(허위·과장 합격/성적 보장 문구)
 * 5) 한글 고아 글자(외톨이 음절) 경고
 * 6) 한 페이지 한 주제 오버플로 검사
 */
@Injectable()
export class TextbookQcService {
  inspect(request: PdfRenderRequest, sourceMaterial?: string | null): PdfQcReport {
    const errors: string[] = [];
    const warnings: string[] = [];

    // 1) 스키마 검증
    if (!request.exportId?.trim() || !request.courseId?.trim()) {
      errors.push("SCHEMA_ERROR: exportId와 courseId는 필수입니다.");
    }
    if (!request.title?.trim()) {
      errors.push("SCHEMA_ERROR: 교재 제목(title)이 비어 있습니다.");
    }
    if (request.meta?.label !== "AI 초안") {
      errors.push("SCHEMA_ERROR: 교재 메타 라벨은 반드시 'AI 초안'이어야 합니다.");
    }

    // 2) 단원 수 검증 (2~8단원)
    const sections = Array.isArray(request.sections) ? request.sections : [];
    if (
      sections.length < AI_TEXTBOOK_LIMITS.minUnits ||
      sections.length > AI_TEXTBOOK_LIMITS.maxUnits
    ) {
      errors.push(
        `UNIT_COUNT_OUT_OF_RANGE: 단원 수는 ${AI_TEXTBOOK_LIMITS.minUnits}~${AI_TEXTBOOK_LIMITS.maxUnits}개여야 합니다(현재 ${sections.length}개).`,
      );
    }

    const normalizedSource = (sourceMaterial ?? "").toLowerCase();

    for (const section of sections) {
      const prefix = `${section.order}단원`;

      if (!section.unitTitle?.trim()) {
        errors.push(`SCHEMA_ERROR(${prefix}): 단원 제목이 비어 있습니다.`);
      }
      if (!Array.isArray(section.lectureNotes) || section.lectureNotes.length === 0) {
        errors.push(`SCHEMA_ERROR(${prefix}): 핵심 강의 노트(lectureNotes)가 비어 있습니다.`);
      }
      if (!Array.isArray(section.practice) || section.practice.length === 0) {
        errors.push(`SCHEMA_ERROR(${prefix}): 연습문제(practice)가 비어 있습니다.`);
      }
      if (!Array.isArray(section.qa) || section.qa.length === 0) {
        errors.push(`SCHEMA_ERROR(${prefix}): Q&A가 비어 있습니다.`);
      }
      if (!section.summary?.trim()) {
        errors.push(`SCHEMA_ERROR(${prefix}): 단원 요약(summary)이 비어 있습니다.`);
      }

      const sectionTexts = [
        section.unitTitle ?? "",
        ...(section.lectureNotes ?? []),
        ...(section.practice ?? []).flatMap((p) => [p.prompt ?? "", p.solution ?? ""]),
        ...(section.qa ?? []).flatMap((q) => [q.question ?? "", q.answer ?? ""]),
        section.summary ?? "",
      ];
      const joined = sectionTexts.join("\n");

      // 3) 금칙(허위·과장) 문구 검사
      for (const forbidden of FORBIDDEN_PHRASE_PATTERNS) {
        if (forbidden.pattern.test(joined)) {
          errors.push(`FORBIDDEN_CLAIM(${prefix}): 허위·과장 의심 문구('${forbidden.label}')가 포함되었습니다.`);
        }
      }

      // 4) 근거 인용 누락 검사
      const citationMatch = joined.match(UNGROUNDED_CITATION_PATTERN);
      if (citationMatch) {
        const keyword = citationMatch[0].toLowerCase();
        const groundedInSource = normalizedSource.length > 0 && normalizedSource.includes(keyword);
        const markedNeedsCheck = joined.includes("확인 필요");
        if (!groundedInSource && !markedNeedsCheck) {
          errors.push(
            `MISSING_CITATION(${prefix}): 참고 자료에 없는 인용 표현('${citationMatch[0]}')에 '확인 필요' 표기가 누락되었습니다.`,
          );
        }
      }

      // 5) 한글 고아 글자(외톨이 1음절) 검사
      for (const text of sectionTexts) {
        const trimmed = text.trim();
        if (!trimmed) continue;
        if (trimmed.length >= 24 && /\s[가-힣][.?!]?$/.test(trimmed)) {
          warnings.push(`KOREAN_ORPHAN(${prefix}): 문장 끝에 외톨이 한글 음절이 감지되었습니다.`);
          break;
        }
      }

      // 6) 한 페이지 오버플로 검사
      if (
        joined.length > MAX_SECTION_CHARS ||
        (section.lectureNotes?.length ?? 0) > MAX_LECTURE_NOTES_PER_PAGE
      ) {
        errors.push(
          `PAGE_OVERFLOW(${prefix}): 단일 페이지 분량 한도(${MAX_SECTION_CHARS}자 / 노트 ${MAX_LECTURE_NOTES_PER_PAGE}개)를 초과했습니다.`,
        );
      }
    }

    return {
      passed: errors.length === 0,
      warnings,
      errors,
    };
  }
}
