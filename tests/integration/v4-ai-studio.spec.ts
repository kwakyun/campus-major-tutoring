import "reflect-metadata";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PdfRenderRequest } from "../../apps/api/src/common/ports/pdf-renderer.port";

const require = createRequire(import.meta.url);
const {
  AI_MODEL_ROUTING,
  AI_LLM_GENERATOR_VERSION,
  AI_FALLBACK_GENERATOR_VERSION,
} = require("../../apps/api/dist_app/common/ports/ai-provider.port.js");
const { DisabledAiProvider } = require(
  "../../apps/api/dist_app/modules/ai-studio/providers/disabled-ai.provider.js",
);
const { StubAiProvider } = require(
  "../../apps/api/dist_app/modules/ai-studio/providers/stub-ai.provider.js",
);
const { GeminiAiProvider } = require(
  "../../apps/api/dist_app/modules/ai-studio/providers/gemini-ai.provider.js",
);
const { assertAllowedAiModel } = require(
  "../../apps/api/dist_app/modules/ai-studio/providers/ai-provider.utils.js",
);
const { AiUsageRepository } = require(
  "../../apps/api/dist_app/modules/ai-studio/quota/ai-usage.repository.js",
);
const { AiQuotaService } = require(
  "../../apps/api/dist_app/modules/ai-studio/quota/ai-quota.service.js",
);
const { TextbookQcService } = require(
  "../../apps/api/dist_app/modules/ai-studio/textbook/textbook-qc.service.js",
);
const { TypstPdfRenderer } = require(
  "../../apps/api/dist_app/modules/ai-studio/textbook/typst-pdf.renderer.js",
);
const {
  CurriculumDraftService,
  sanitizePromptText,
} = require("../../apps/api/dist_app/modules/curriculum-ai/curriculum-draft.service.js");

function samplePdfRequest(overrides: Partial<PdfRenderRequest> = {}): PdfRenderRequest {
  return {
    exportId: "tbx-unit-test-1",
    courseId: "course-unit-test-1",
    title: "자료구조 핵심 완성",
    subtitle: "그래프와 트리 알고리즘 3단계 실습",
    sections: [
      {
        order: 1,
        unitTitle: "1단원: 스택과 큐 핵심 구조",
        lectureNotes: [
          "선형 자료구조의 LIFO와 FIFO 동작 원리 비교",
          "배열 기반 구현과 연결 리스트 구현의 시간복잡도 차이",
          "대표 과제 유형과 경계 조건 점검",
        ],
        practice: [
          {
            prompt: "두 개의 스택으로 큐를 구현하는 연산 절차를 설명하세요.",
            solution: "입력 스택과 출력 스택을 분리해 평균 O(1) 분할상환 비용을 달성합니다.",
          },
        ],
        qa: [
          {
            question: "원형 큐에서 공백과 포화 상태를 어떻게 구분하나요?",
            answer: "한 칸을 비워 두거나 별도 size 카운터를 관리해 구분합니다.",
          },
        ],
        summary: "스택과 큐의 핵심 연산과 시간복잡도를 정리했습니다.",
      },
      {
        order: 2,
        unitTitle: "2단원: 그래프 탐색 BFS와 DFS",
        lectureNotes: [
          "인접 행렬과 인접 리스트 표현의 메모리·탐색 비용 비교",
          "BFS 최단 경로 보장과 방문 체크 시점",
          "DFS 재귀 호출 스택 깊이 및 사이클 탐지",
        ],
        practice: [
          {
            prompt: "무가중치 그래프에서 최단 거리를 구하는 탐색 방식을 고르세요.",
            solution: "레벨 순서로 확장하는 BFS를 적용하면 최단 간선 수를 보장합니다.",
          },
        ],
        qa: [
          {
            question: "방문 배열을 큐 삽입 시점에 표시해야 하는 이유는 무엇인가요?",
            answer: "중복 삽입을 방지해 메모리 초과와 중복 탐색을 막기 위해서입니다.",
          },
        ],
        summary: "BFS와 DFS의 적용 기준과 구현 시 주의점을 점검했습니다.",
      },
    ],
    meta: {
      generatorVersion: AI_LLM_GENERATOR_VERSION,
      createdAt: "2026-12-26T00:00:00.000Z",
      label: "AI 초안",
    },
    ...overrides,
  };
}

describe("V4 AI 스튜디오 통합 검증 (프로바이더·라우팅·쿼터·에이전트·QC·Typst)", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let tmpDir: string;
  const savedStorageDir = process.env.TEXTBOOK_STORAGE_DIR;

  beforeAll(() => {
    fetchSpy = vi.spyOn(globalThis, "fetch");
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "cmt-v4-ai-unit-"));
    process.env.TEXTBOOK_STORAGE_DIR = tmpDir;
  });

  afterAll(() => {
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    rmSync(tmpDir, { recursive: true, force: true });
    if (savedStorageDir === undefined) delete process.env.TEXTBOOK_STORAGE_DIR;
    else process.env.TEXTBOOK_STORAGE_DIR = savedStorageDir;
  });

  it("AiProviderPort 어댑터: disabled·stub·gemini(키 미설정 시 disabled 동일) & 모델 라우팅 검증", async () => {
    expect(AI_MODEL_ROUTING.curriculumDraft.modelId).toBe("gemini-3.1-flash-lite");
    expect(AI_MODEL_ROUTING.textbook.modelId).toBe("gemini-3.8-flash");
    expect(AI_MODEL_ROUTING.qcReview.modelId).toBe("gemini-3.1-flash-lite");

    // 무료 티어/미등록 모델 거부
    expect(() =>
      assertAllowedAiModel({ tier: "flash-lite", modelId: "gemini-2.0-flash-exp" }),
    ).toThrow(/AI_MODEL_NOT_ALLOWED/);

    const disabled = new DisabledAiProvider();
    expect(disabled.isLive()).toBe(false);
    await expect(
      disabled.generate({
        task: "curriculum_draft",
        model: AI_MODEL_ROUTING.curriculumDraft,
        systemPrompt: "sys",
        userPrompt: "{}",
      }),
    ).rejects.toThrow(/AI_PROVIDER_DISABLED/);

    const geminiNoKey = new GeminiAiProvider({ AI_PROVIDER_MODE: "gemini" });
    expect(geminiNoKey.isLive()).toBe(false);
    await expect(
      geminiNoKey.generate({
        task: "curriculum_draft",
        model: AI_MODEL_ROUTING.curriculumDraft,
        systemPrompt: "sys",
        userPrompt: "{}",
      }),
    ).rejects.toThrow(/AI_PROVIDER_DISABLED/);

    const stub = new StubAiProvider();
    expect(stub.isLive()).toBe(true);
    const result = await stub.generate({
      task: "curriculum_draft",
      model: AI_MODEL_ROUTING.curriculumDraft,
      systemPrompt: "sys",
      userPrompt: JSON.stringify({ topic: "운영체제", sessionCount: 3 }),
    });
    expect(result.provider).toBe("stub");
    expect(result.estimatedCostKrw).toBe(0);
    expect(result.inputTokens).toBeGreaterThan(0);
    expect(result.outputTokens).toBeGreaterThan(0);
    expect(JSON.parse(result.text).unitBreakdown).toHaveLength(3);
  });

  it("AiQuotaService: 실패·폴백 미차감, 월 한도 20/2, 하드캡 30/3, 동시 교재 잡 1개", () => {
    const repo = new AiUsageRepository();
    const quota = new AiQuotaService(repo);
    const tutorId = "tutor-quota-test";

    // 실패 및 비과금 폴백 이벤트는 차감되지 않음
    quota.recordUsage({
      tutorId,
      task: "curriculum_draft",
      usageKind: "curriculumDraft",
      modelId: "gemini-3.1-flash-lite",
      inputTokens: 100,
      outputTokens: 0,
      estimatedCostKrw: 0,
      cached: false,
      succeeded: false,
      billable: false,
    });
    expect(quota.getUsageSummary(tutorId).curriculumDraft.used).toBe(0);

    // 동시 교재 잡 1개 제한
    quota.acquireTextbookJobSlot(tutorId, "job-1");
    expect(() => quota.acquireTextbookJobSlot(tutorId, "job-2")).toThrow(/최대 1개/);
    quota.releaseTextbookJobSlot(tutorId, "job-1");
    quota.acquireTextbookJobSlot(tutorId, "job-2");
    quota.releaseTextbookJobSlot(tutorId, "job-2");

    // 교재 월 한도 2권 및 하드캡 3권
    for (let i = 0; i < 2; i += 1) {
      quota.recordUsage({
        tutorId,
        task: "unit_content",
        usageKind: "textbook",
        modelId: "gemini-3.8-flash",
        inputTokens: 200,
        outputTokens: 500,
        estimatedCostKrw: 0,
        cached: false,
        succeeded: true,
        billable: true,
      });
    }
    expect(() => quota.assertCanGenerate(tutorId, "textbook")).toThrow(/한도/);

    // 보너스로 1권 더 허용해도 3권(하드캡) 도달 시 절대 초과 불가
    quota.assertCanGenerate(tutorId, "textbook", { bonusLimit: 5 });
    quota.recordUsage({
      tutorId,
      task: "unit_content",
      usageKind: "textbook",
      modelId: "gemini-3.8-flash",
      inputTokens: 200,
      outputTokens: 500,
      estimatedCostKrw: 0,
      cached: false,
      succeeded: true,
      billable: true,
    });
    expect(() => quota.assertCanGenerate(tutorId, "textbook", { bonusLimit: 10 })).toThrow(
      /절대 상한/,
    );
  });

  it("CurriculumDraftService: PII 제거, LLM 오류 시 규칙 기반 폴백(쿼터 미차감), Stub 시 llm-agent-v3", async () => {
    const sanitized = sanitizePromptText(
      "학습자 이름: 김철수, 연락처 010-1234-5678, 학번: 20231234, test@univ.ac.kr 자료구조 질문",
    );
    expect(sanitized).not.toContain("김철수");
    expect(sanitized).not.toContain("010-1234-5678");
    expect(sanitized).not.toContain("20231234");
    expect(sanitized).not.toContain("test@univ.ac.kr");

    const repo = new AiUsageRepository();
    const quota = new AiQuotaService(repo);

    // 1) 실패하는 프로바이더 -> 폴백 + 쿼터 0
    const failingProvider = {
      mode: "stub" as const,
      isLive: () => true,
      generate: async () => {
        throw new Error("SIMULATED_TIMEOUT");
      },
    };
    const draftWithFailure = new CurriculumDraftService(failingProvider, quota);
    const fallbackRes = await draftWithFailure.generateDraft({
      tutorId: "tutor-fb",
      topic: "미적분학 급수",
      sessionCount: 3,
    });
    expect(fallbackRes.generatorVersion).toBe(AI_FALLBACK_GENERATOR_VERSION);
    expect(fallbackRes.label).toBe("기본 초안(무료)");
    expect(quota.getUsageSummary("tutor-fb").curriculumDraft.used).toBe(0);

    // 2) Stub 프로바이더 -> llm-agent-v3 + 쿼터 1
    const draftWithStub = new CurriculumDraftService(new StubAiProvider(), quota);
    const llmRes = await draftWithStub.generateDraft({
      tutorId: "tutor-stub",
      topic: "미적분학 급수",
      sessionCount: 3,
    });
    expect(llmRes.generatorVersion).toBe(AI_LLM_GENERATOR_VERSION);
    expect(llmRes.label).toBe("AI 초안");
    expect(quota.getUsageSummary("tutor-stub").curriculumDraft.used).toBe(1);
  });

  it("TextbookQcService: 정상 통과 · 단원 수 범위 · 금칙어 · 미근거 인용 · 한글 고아 · 오버플로 검사", () => {
    const qc = new TextbookQcService();

    // 정상 통과
    const valid = qc.inspect(samplePdfRequest());
    expect(valid.passed).toBe(true);
    expect(valid.errors).toHaveLength(0);

    // 단원 수 미달 (1단원)
    const tooFew = qc.inspect(
      samplePdfRequest({ sections: samplePdfRequest().sections.slice(0, 1) }),
    );
    expect(tooFew.passed).toBe(false);
    expect(tooFew.errors.some((e: string) => e.includes("UNIT_COUNT_OUT_OF_RANGE"))).toBe(true);

    // 허위·과장 금칙어 ("100% 합격 보장")
    const forbiddenReq = samplePdfRequest();
    forbiddenReq.sections[0].summary = "이 교재만 보면 시험 100% 합격 보장합니다.";
    const forbidden = qc.inspect(forbiddenReq);
    expect(forbidden.passed).toBe(false);
    expect(forbidden.errors.some((e: string) => e.includes("FORBIDDEN_CLAIM"))).toBe(true);

    // 참고 자료 없는 인용 + '확인 필요' 누락
    const ungroundedReq = samplePdfRequest();
    ungroundedReq.sections[0].lectureNotes[0] = "통계청 조사에 따르면 학습 효과가 두 배입니다.";
    const ungrounded = qc.inspect(ungroundedReq, "");
    expect(ungrounded.passed).toBe(false);
    expect(ungrounded.errors.some((e: string) => e.includes("MISSING_CITATION"))).toBe(true);

    // 한글 고아 글자 경고 + 오버플로 오류
    const overflowReq = samplePdfRequest();
    overflowReq.sections[0].summary =
      "이 문장은 충분히 긴 한국어 설명 문장이며 마지막에 외톨이 글자 가";
    overflowReq.sections[1].lectureNotes = Array.from({ length: 10 }, (_, i) => `노트 ${i}`);
    const overflow = qc.inspect(overflowReq);
    expect(overflow.warnings.some((w: string) => w.includes("KOREAN_ORPHAN"))).toBe(true);
    expect(overflow.passed).toBe(false);
    expect(overflow.errors.some((e: string) => e.includes("PAGE_OVERFLOW"))).toBe(true);
  });

  it("TypstPdfRenderer: typst 미설치 시 qc_passed(TYPST_NOT_INSTALLED)로 소스 보관, mock 컴파일러 시 ready", async () => {
    const qc = new TextbookQcService();

    // 1) typst 미설치 시뮬레이션
    const noTypstRenderer = new TypstPdfRenderer(qc, {
      getVersion: async () => null,
      compile: async () => {
        throw new Error("should not be called");
      },
    });
    const sourceOnlyRes = await noTypstRenderer.render(
      samplePdfRequest({ exportId: "tbx-no-typst" }),
    );
    expect(sourceOnlyRes.status).toBe("qc_passed");
    expect(sourceOnlyRes.failureReason).toBe("TYPST_NOT_INSTALLED");
    expect(sourceOnlyRes.engineVersion).toBe("typst-source-only");
    expect(sourceOnlyRes.storageKey).toBeTruthy();
    expect(existsSync(sourceOnlyRes.storageKey!)).toBe(true);

    // 2) typst 설치 시뮬레이션 -> ready + PDF 생성
    const mockCompiledRenderer = new TypstPdfRenderer(qc, {
      getVersion: async () => "0.14.2",
      compile: async (_typPath: string, pdfPath: string) => {
        writeFileSync(
          pdfPath,
          "%PDF-1.4\n1 0 obj<</Type/Page>>endobj\n2 0 obj<</Type/Page>>endobj\n%%EOF\n",
        );
      },
    });
    const readyRes = await mockCompiledRenderer.render(
      samplePdfRequest({ exportId: "tbx-compiled-ok" }),
    );
    expect(readyRes.status).toBe("ready");
    expect(readyRes.engineVersion).toBe("typst-0.14.2");
    expect(readyRes.fileName).toBe("tbx-compiled-ok.pdf");
    expect(readyRes.pageCount).toBe(2);
    expect(existsSync(readyRes.storageKey!)).toBe(true);
  });
});
