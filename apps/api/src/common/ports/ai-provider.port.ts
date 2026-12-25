export type AiTaskKind =
  | "curriculum_draft"
  | "unit_content"
  | "textbook_qc_review"
  | "demand_cluster_label";
export type AiModelTier = "flash-lite" | "flash";
export type AiProviderMode = "disabled" | "stub" | "gemini";

export interface AiModelRoutingEntry {
  tier: AiModelTier;
  modelId: string;
}

/** D-C4 확정 라우팅: 초안 = 3.1 Flash-Lite, 교재 = 3.8 Flash, QC 리뷰 = 3.1 Flash-Lite */
export const AI_MODEL_ROUTING = {
  curriculumDraft: { tier: "flash-lite", modelId: "gemini-3.1-flash-lite" },
  textbook: { tier: "flash", modelId: "gemini-3.8-flash" },
  qcReview: { tier: "flash-lite", modelId: "gemini-3.1-flash-lite" },
} as const satisfies Record<"curriculumDraft" | "textbook" | "qcReview", AiModelRoutingEntry>;

export const AI_LLM_GENERATOR_VERSION = "llm-agent-v3";
export const AI_FALLBACK_GENERATOR_VERSION = "rule-based-template-v2";
export const AI_DEFAULT_TIMEOUT_MS = 20000;

export interface AiGenerateRequest {
  task: AiTaskKind;
  model: AiModelRoutingEntry;
  systemPrompt: string;
  userPrompt: string;
  responseJsonSchema?: Record<string, unknown>;
  maxOutputTokens?: number;
  promptCacheKey?: string;
  timeoutMs?: number;
}

export interface AiGenerateResult {
  text: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostKrw: number;
  cached: boolean;
  provider: "stub" | "gemini";
}

export interface AiProviderPort {
  readonly mode: AiProviderMode;
  /** mode !== "disabled" && 자격증명 존재일 때만 true. 기본 false. */
  isLive(): boolean;
  generate(request: AiGenerateRequest): Promise<AiGenerateResult>;
}

export const AI_PROVIDER = Symbol("AI_PROVIDER");
