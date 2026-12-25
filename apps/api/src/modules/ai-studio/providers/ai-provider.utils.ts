import {
  AI_MODEL_ROUTING,
  type AiModelRoutingEntry,
  type AiModelTier,
  type AiProviderMode,
} from "../../../common/ports/ai-provider.port";

const ALLOWED_MODEL_IDS = new Set<string>(
  Object.values(AI_MODEL_ROUTING).map((entry) => entry.modelId),
);

/**
 * AI_PROVIDER_MODE 환경변수 해석 (기본값: "disabled").
 * 알 수 없는 값은 안전하게 "disabled"로 폴백한다.
 */
export function resolveAiProviderMode(env: NodeJS.ProcessEnv = process.env): AiProviderMode {
  const raw = env.AI_PROVIDER_MODE?.trim().toLowerCase();
  if (raw === "stub") return "stub";
  if (raw === "gemini") return "gemini";
  return "disabled";
}

/**
 * W1 동결 AI_MODEL_ROUTING에 등록된 유료/정식 티어 모델만 허용한다.
 * 무료 티어 모델이나 미등록 모델 ID는 즉시 거부한다.
 */
export function assertAllowedAiModel(model: AiModelRoutingEntry): void {
  const id = model?.modelId?.trim();
  if (!id || !ALLOWED_MODEL_IDS.has(id) || /free|exp/i.test(id)) {
    throw new Error(`AI_MODEL_NOT_ALLOWED: 허용되지 않은 모델입니다(${id ?? "unknown"}).`);
  }
}

/**
 * 토큰 사용량 기반 예상 비용(원) 산정.
 * 가짜(stub) 프로바이더는 호출부에서 0원으로 고정하며, gemini 계측용 근사 단가를 사용한다.
 */
export function estimateAiCostKrw(
  tier: AiModelTier,
  inputTokens: number,
  outputTokens: number,
  cached: boolean,
): number {
  const safeInput = Math.max(0, inputTokens);
  const safeOutput = Math.max(0, outputTokens);
  // 1M 토큰당 보수적 원화 추정치 (flash-lite: 입력 150원/출력 600원, flash: 입력 450원/출력 1,800원)
  const inputRatePerMillion = tier === "flash" ? 450 : 150;
  const outputRatePerMillion = tier === "flash" ? 1800 : 600;
  const effectiveInputRate = cached ? inputRatePerMillion * 0.25 : inputRatePerMillion;
  const krw = (safeInput * effectiveInputRate + safeOutput * outputRatePerMillion) / 1_000_000;
  return Number(krw.toFixed(4));
}

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3));
}
