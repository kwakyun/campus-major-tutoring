import { Injectable, Logger, Optional } from "@nestjs/common";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type {
  PdfRendererPort,
  PdfRenderRequest,
  PdfRenderResult,
} from "../../../common/ports/pdf-renderer.port";
import { TextbookQcService } from "./textbook-qc.service";

const execFileAsync = promisify(execFile);

export interface TypstBinaryRunner {
  getVersion(): Promise<string | null>;
  compile(typFilePath: string, pdfFilePath: string, rootDir: string): Promise<void>;
}

const DEFAULT_TYPST_RUNNER: TypstBinaryRunner = {
  async getVersion(): Promise<string | null> {
    try {
      const { stdout } = await execFileAsync("typst", ["--version"], { timeout: 5000 });
      const match = stdout.trim().match(/typst\s+([\d.]+)/i);
      return match ? match[1] : stdout.trim() || "unknown";
    } catch {
      return null;
    }
  },
  async compile(typFilePath: string, pdfFilePath: string, rootDir: string): Promise<void> {
    await execFileAsync("typst", ["compile", "--root", rootDir, typFilePath, pdfFilePath], {
      timeout: 30000,
    });
  },
};

function escapeTypstString(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, "\\n");
}

function resolveRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), "../.."),
    path.resolve(__dirname, "../../../../../.."),
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, "templates/textbook/textbook.typ"))) {
      return dir;
    }
  }
  return process.cwd();
}

/**
 * Typst 기반 교재 PDF 렌더러 (`PdfRendererPort` 구현).
 * - 로컬 `var/textbook-exports/` 디렉터리만 사용한다(클라우드·외부 저장소 금지).
 * - `typst` 바이너리가 있으면 `typst compile` 실행 후 `ready` 반환.
 * - `typst` 바이너리가 없으면 `.typ` 소스만 보관하고 `qc_passed` (`failureReason: "TYPST_NOT_INSTALLED"`) 반환.
 */
@Injectable()
export class TypstPdfRenderer implements PdfRendererPort {
  readonly engine = "typst";
  private readonly logger = new Logger(TypstPdfRenderer.name);
  private readonly runner: TypstBinaryRunner;

  constructor(
    private readonly qcService: TextbookQcService,
    @Optional() runner?: TypstBinaryRunner,
  ) {
    this.runner = runner ?? DEFAULT_TYPST_RUNNER;
  }

  getStorageDir(): string {
    const configured = process.env.TEXTBOOK_STORAGE_DIR?.trim();
    if (configured) return path.resolve(configured);
    return path.join(resolveRepoRoot(), "var", "textbook-exports");
  }

  async render(request: PdfRenderRequest, sourceMaterial?: string | null): Promise<PdfRenderResult> {
    const qc = this.qcService.inspect(request, sourceMaterial);
    if (!qc.passed) {
      return {
        status: "qc_failed",
        fileName: null,
        storageKey: null,
        pageCount: null,
        byteLength: null,
        engineVersion: "typst-qc-failed",
        qc,
        failureReason: "QC_FAILED",
      };
    }

    const storageDir = this.getStorageDir();
    mkdirSync(storageDir, { recursive: true });

    const safeExportId = request.exportId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const typFileName = `${safeExportId}.typ`;
    const pdfFileName = `${safeExportId}.pdf`;
    const typFilePath = path.join(storageDir, typFileName);
    const pdfFilePath = path.join(storageDir, pdfFileName);

    const repoRoot = resolveRepoRoot();
    const templatePath = path.join(repoRoot, "templates/textbook/textbook.typ");
    const typSource = this.buildTypstDocument(request, templatePath);

    writeFileSync(typFilePath, typSource, "utf8");
    const typStats = statSync(typFilePath);
    const estimatedPages = request.sections.length + 1;

    const typstVersion = await this.runner.getVersion();
    if (!typstVersion) {
      this.logger.warn(
        `[TypstPdfRenderer] typst 바이너리가 설치되어 있지 않아 소스(${typFileName})만 보관합니다.`,
      );
      return {
        status: "qc_passed",
        fileName: typFileName,
        storageKey: typFilePath,
        pageCount: estimatedPages,
        byteLength: typStats.size,
        engineVersion: "typst-source-only",
        qc,
        failureReason: "TYPST_NOT_INSTALLED",
      };
    }

    try {
      await this.runner.compile(typFilePath, pdfFilePath, repoRoot);
      const pdfBuffer = readFileSync(pdfFilePath);
      const pageCount = this.countPdfPages(pdfBuffer) ?? estimatedPages;

      return {
        status: "ready",
        fileName: pdfFileName,
        storageKey: pdfFilePath,
        pageCount,
        byteLength: pdfBuffer.byteLength,
        engineVersion: `typst-${typstVersion}`,
        qc,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`[TypstPdfRenderer] typst compile 실패: ${msg}`);
      return {
        status: "failed",
        fileName: typFileName,
        storageKey: typFilePath,
        pageCount: null,
        byteLength: typStats.size,
        engineVersion: `typst-${typstVersion}`,
        qc,
        failureReason: "TYPST_COMPILE_ERROR",
      };
    }
  }

  buildTypstDocument(request: PdfRenderRequest, templatePath: string): string {
    const templatePreamble = existsSync(templatePath)
      ? readFileSync(templatePath, "utf8")
      : `// inline fallback template\n#let textbook-doc(title: "", subtitle: "", label: "AI 초안", generator-version: "", created-at: "", body) = { [== #title\\n#body] }\n#let textbook-unit(order: 1, unit-title: "", notes: (), practices: (), qas: (), summary: "") = { [=== #unit-title\\n#summary] }`;

    const unitBlocks = request.sections
      .map((sec) => {
        const notesList = sec.lectureNotes.map((n) => `"${escapeTypstString(n)}"`).join(", ");
        const practicesList = sec.practice
          .map(
            (p) =>
              `(prompt: "${escapeTypstString(p.prompt)}", solution: "${escapeTypstString(p.solution)}")`,
          )
          .join(", ");
        const qaList = sec.qa
          .map(
            (q) =>
              `(question: "${escapeTypstString(q.question)}", answer: "${escapeTypstString(q.answer)}")`,
          )
          .join(", ");

        return [
          `#textbook-unit(`,
          `  order: ${sec.order},`,
          `  unit-title: "${escapeTypstString(sec.unitTitle)}",`,
          `  notes: (${notesList},),`,
          `  practices: (${practicesList},),`,
          `  qas: (${qaList},),`,
          `  summary: "${escapeTypstString(sec.summary)}",`,
          `)`,
        ].join("\n");
      })
      .join("\n\n");

    return [
      templatePreamble,
      "",
      `#show: textbook-doc.with(`,
      `  title: "${escapeTypstString(request.title)}",`,
      `  subtitle: "${escapeTypstString(request.subtitle ?? "")}",`,
      `  label: "${escapeTypstString(request.meta.label)}",`,
      `  generator-version: "${escapeTypstString(request.meta.generatorVersion)}",`,
      `  created-at: "${escapeTypstString(request.meta.createdAt)}",`,
      `)`,
      "",
      unitBlocks,
      "",
    ].join("\n");
  }

  private countPdfPages(pdfBuffer: Buffer): number | null {
    const latin = pdfBuffer.toString("latin1");
    const matches = latin.match(/\/Type\s*\/Page\b/g);
    return matches && matches.length > 0 ? matches.length : null;
  }
}
