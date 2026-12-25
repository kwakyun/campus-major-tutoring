export interface PdfSectionInput {
  order: number;
  unitTitle: string;
  lectureNotes: string[]; // 튜터용 핵심 3~5포인트
  practice: { prompt: string; solution: string }[];
  qa: { question: string; answer: string }[];
  summary: string;
}

export interface PdfRenderRequest {
  exportId: string;
  courseId: string;
  title: string;
  subtitle?: string | null;
  sections: PdfSectionInput[];
  meta: { generatorVersion: string; createdAt: string; label: "AI 초안" };
}

export interface PdfQcReport {
  passed: boolean;
  warnings: string[];
  errors: string[];
}

export interface PdfRenderResult {
  status: "ready" | "qc_passed" | "qc_failed" | "failed"; // qc_passed = Typst 바이너리 없어 소스만 보관
  fileName: string | null;
  storageKey: string | null;
  pageCount: number | null;
  byteLength: number | null;
  engineVersion: string; // 예: "typst-0.14.2" 또는 "typst-source-only"
  qc: PdfQcReport;
  failureReason?: string; // 예: "TYPST_NOT_INSTALLED"
}

export interface PdfRendererPort {
  readonly engine: string;
  render(request: PdfRenderRequest): Promise<PdfRenderResult>;
}

export const PDF_RENDERER = Symbol("PDF_RENDERER");
