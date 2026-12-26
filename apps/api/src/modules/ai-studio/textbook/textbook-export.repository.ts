import { Injectable } from "@nestjs/common";
import type { PdfQcReport } from "../../../common/ports/pdf-renderer.port";
import { ResettableForTest } from "../../../common/resettable";

export type TextbookExportStatus =
  | "queued"
  | "rendering"
  | "qc_passed"
  | "ready"
  | "qc_failed"
  | "failed";

export interface TextbookExportView {
  exportId: string;
  courseId: string;
  status: TextbookExportStatus;
  pageCount: number | null;
  fileName: string | null;
  engineVersion: string | null;
  downloadUrl: string | null;
  qcReport: PdfQcReport | null;
  createdAt: string;
  updatedAt: string;
}

export interface TextbookExportRecord extends TextbookExportView {
  tutorId: string;
  storageKey: string | null;
  byteLength: number | null;
  failureReason?: string;
  statusHistory: TextbookExportStatus[];
}

/**
 * 교재 PDF 내보내기 작업 상태 인메모리 저장소.
 * PostgreSQL 스키마는 db/migrations/0006 + 0009 (`course_textbook_exports`)에 정의된다.
 */
@Injectable()
export class TextbookExportRepository implements ResettableForTest {
  private records = new Map<string, TextbookExportRecord>();

  resetForTest(): void {
    this.records.clear();
  }

  save(record: TextbookExportRecord): TextbookExportRecord {
    const copy: TextbookExportRecord = {
      ...record,
      qcReport: record.qcReport
        ? {
            passed: record.qcReport.passed,
            warnings: [...record.qcReport.warnings],
            errors: [...record.qcReport.errors],
          }
        : null,
      statusHistory: [...record.statusHistory],
    };
    this.records.set(copy.exportId, copy);
    return copy;
  }

  findById(exportId: string): TextbookExportRecord | undefined {
    const found = this.records.get(exportId);
    if (!found) return undefined;
    return {
      ...found,
      qcReport: found.qcReport
        ? {
            passed: found.qcReport.passed,
            warnings: [...found.qcReport.warnings],
            errors: [...found.qcReport.errors],
          }
        : null,
      statusHistory: [...found.statusHistory],
    };
  }

  listByCourse(courseId: string): TextbookExportRecord[] {
    return [...this.records.values()]
      .filter((r) => r.courseId === courseId)
      .map((r) => ({ ...r, statusHistory: [...r.statusHistory] }));
  }

  toPublicView(record: TextbookExportRecord): TextbookExportView {
    return {
      exportId: record.exportId,
      courseId: record.courseId,
      status: record.status,
      pageCount: record.pageCount,
      fileName: record.fileName,
      engineVersion: record.engineVersion,
      downloadUrl: record.downloadUrl,
      qcReport: record.qcReport,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
