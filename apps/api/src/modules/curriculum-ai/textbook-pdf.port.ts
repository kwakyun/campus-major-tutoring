import { UnitBreakdownItem } from "../course/course.types";

/**
 * 추후 Pro 월구독 튜터용 AI PDF 교재 자동 생성 요청 모델 (`POST /tutor/courses/{id}/textbook-pdf`).
 * 현재는 인터페이스(포트)만 정의해 두고, 추후 PDF 렌더링 엔진(M7)에서 구현체를 바인딩한다.
 */
export interface TextbookPdfRequest {
  courseId: string;
  tutorId: string;
  title: string;
  category?: string | null;
  customTopic?: string | null;
  learningGoal: string;
  unitBreakdown: UnitBreakdownItem[];
  expectedOutcome?: string | null;
  sourceMaterial?: string | null;
  level?: string | null;
}

export interface TextbookPdfSection {
  unitTitle: string;
  summary: string;
  practicePrompt: string;
}

export interface TextbookPdfResult {
  exportId: string;
  courseId: string;
  status: "planned" | "queued" | "ready";
  fileName: string;
  pageCountEstimate: number;
  sections: TextbookPdfSection[];
  downloadUrl: string | null;
  generatedAt: string;
  engineVersion: string;
}

/**
 * PDF 교재 자동 생성 포트 (`course_textbook_exports` 영속화 및 바이너리 PDF 렌더링 확장 지점).
 */
export interface TextbookPdfGeneratorPort {
  generatePdfOutline(input: TextbookPdfRequest): Promise<TextbookPdfResult> | TextbookPdfResult;
}

export const TEXTBOOK_PDF_GENERATOR = Symbol("TEXTBOOK_PDF_GENERATOR");
