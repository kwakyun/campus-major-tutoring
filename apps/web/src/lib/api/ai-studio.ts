/**
 * V4 AI 스튜디오 웹 API 클라이언트 (W2-E).
 *
 * 주의: apps/web/src/lib/generated/api-operations.ts는 W3에서 최종 일괄 재생성하므로
 * 신규 5개 operation은 apiEndpoint() 대신 { method, path }를 request()에 직접 전달한다.
 */
import { ApiError, getApiBaseUrl, parseErrorBody, request } from "./http";

// ==========================================
// 1. AI 사용량 · 쿼터 (GET /tutor/ai-usage)
// ==========================================

export interface AiUsageBucket {
  used: number;
  monthlyLimit: number;
  hardCap: number;
}

export interface AiUsageSummary {
  periodStart: string;
  periodEnd: string;
  curriculumDraft: AiUsageBucket;
  textbook: AiUsageBucket;
}

export async function getMyAiUsage(): Promise<AiUsageSummary> {
  return request<AiUsageSummary>({
    method: "GET",
    path: "/tutor/ai-usage",
  });
}

// ==========================================
// 2. AI① 수요 인사이트 (GET /tutor/demand-insights)
// ==========================================

export interface DemandInsightCluster {
  clusterId: string;
  label: string;
  keywords: string[];
  requestCount: number;
  waitlistCount: number;
  medianBudget: number | null;
  openCourseCount: number;
  matchScore: number;
  reasonCodes: string[];
}

export interface DemandInsightList {
  items: DemandInsightCluster[];
  generatedAt: string;
  windowDays: number;
  modelVersion: string;
}

export async function getTutorDemandInsights(lifeZoneId?: string): Promise<DemandInsightList> {
  const query = lifeZoneId ? `lifeZoneId=${encodeURIComponent(lifeZoneId)}` : undefined;
  return request<DemandInsightList>(
    {
      method: "GET",
      path: "/tutor/demand-insights",
    },
    {},
    query,
  );
}

// ==========================================
// 3. AI② 교재 PDF 파이프라인
//    - POST /tutor/courses/{id}/textbook-pdf
//    - GET  /tutor/courses/{id}/textbook-pdf/{exportId}
//    - GET  /tutor/courses/{id}/textbook-pdf/{exportId}/download
// ==========================================

export type TextbookExportStatus =
  | "queued"
  | "rendering"
  | "qc_passed"
  | "ready"
  | "qc_failed"
  | "failed";

export interface TextbookQcReport {
  passed: boolean;
  warnings: string[];
  errors: string[];
}

export interface TextbookExport {
  exportId: string;
  courseId: string;
  status: TextbookExportStatus;
  pageCount: number | null;
  fileName: string | null;
  engineVersion: string | null;
  downloadUrl: string | null;
  qcReport: TextbookQcReport | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTextbookPdfInput {
  unitCount?: number;
  level?: string;
}

export async function createCourseTextbookPdf(
  courseId: string,
  input: CreateTextbookPdfInput = {},
): Promise<TextbookExport> {
  return request<TextbookExport>(
    {
      method: "POST",
      path: `/tutor/courses/${encodeURIComponent(courseId)}/textbook-pdf`,
    },
    {
      body: JSON.stringify(input),
    },
  );
}

export async function getCourseTextbookPdf(
  courseId: string,
  exportId: string,
): Promise<TextbookExport> {
  return request<TextbookExport>({
    method: "GET",
    path: `/tutor/courses/${encodeURIComponent(courseId)}/textbook-pdf/${encodeURIComponent(exportId)}`,
  });
}

export function getCourseTextbookPdfDownloadUrl(courseId: string, exportId: string): string {
  return `${getApiBaseUrl()}/tutor/courses/${encodeURIComponent(courseId)}/textbook-pdf/${encodeURIComponent(exportId)}/download`;
}

export async function downloadCourseTextbookPdf(
  courseId: string,
  exportId: string,
): Promise<Blob> {
  const response = await fetch(getCourseTextbookPdfDownloadUrl(courseId, exportId), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  if (!response.ok) {
    const { code, message } = await parseErrorBody(response);
    throw new ApiError(response.status, code, message);
  }

  return response.blob();
}
