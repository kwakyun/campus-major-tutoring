import {
  AI_DEFAULT_TIMEOUT_MS,
  type AiGenerateRequest,
  type AiGenerateResult,
  type AiProviderMode,
  type AiProviderPort,
} from "../../../common/ports/ai-provider.port";
import {
  assertAllowedAiModel,
  estimateAiCostKrw,
  estimateTokenCount,
  resolveAiProviderMode,
} from "./ai-provider.utils";

interface GeminiApiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    cachedContentTokenCount?: number;
  };
}

/**
 * Gemini HTTP 어댑터 (코드만 구현 — AI_PROVIDER_MODE=gemini 및 GEMINI_API_KEY 모두 존재할 때만 활성).
 * 키 또는 모드가 없으면 DisabledAiProvider와 동일하게 동작하며 외부 호출 0건이다.
 * B5 규칙상 fetch()는 오직 ai-studio/providers/** 내부에서만 허용된다.
 */
export class GeminiAiProvider implements AiProviderPort {
  readonly mode: AiProviderMode = "gemini";

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  isLive(): boolean {
    return resolveAiProviderMode(this.env) === "gemini" && Boolean(this.env.GEMINI_API_KEY?.trim());
  }

  async generate(request: AiGenerateRequest): Promise<AiGenerateResult> {
    if (!this.isLive()) {
      throw new Error(
        "AI_PROVIDER_DISABLED: GEMINI_API_KEY 또는 AI_PROVIDER_MODE=gemini 설정이 없어 비활성 상태입니다.",
      );
    }

    assertAllowedAiModel(request.model);

    const apiKey = this.env.GEMINI_API_KEY!.trim();
    const baseUrl = (
      this.env.GEMINI_API_BASE_URL?.trim() || "https://generativelanguage.googleapis.com/v1beta"
    ).replace(/\/+$/, "");
    const endpoint = `${baseUrl}/models/${encodeURIComponent(request.model.modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const timeoutMs = request.timeoutMs ?? AI_DEFAULT_TIMEOUT_MS;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const generationConfig: Record<string, unknown> = {
        responseMimeType: "application/json",
      };
      if (request.maxOutputTokens !== undefined) {
        generationConfig.maxOutputTokens = request.maxOutputTokens;
      }
      if (request.responseJsonSchema) {
        generationConfig.responseSchema = request.responseJsonSchema;
      }

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: request.systemPrompt }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: request.userPrompt }],
            },
          ],
          generationConfig,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`GEMINI_HTTP_ERROR: status=${response.status}`);
      }

      const body = (await response.json()) as GeminiApiResponse;
      const text =
        body.candidates?.[0]?.content?.parts
          ?.map((part) => part.text ?? "")
          .join("")
          .trim() ?? "";

      if (!text) {
        throw new Error("GEMINI_EMPTY_RESPONSE: 모델 응답 텍스트가 비어 있습니다.");
      }

      const inputTokens =
        body.usageMetadata?.promptTokenCount ??
        estimateTokenCount(`${request.systemPrompt}\n${request.userPrompt}`);
      const outputTokens = body.usageMetadata?.candidatesTokenCount ?? estimateTokenCount(text);
      const cached = Boolean(
        request.promptCacheKey && (body.usageMetadata?.cachedContentTokenCount ?? 0) > 0,
      );
      const estimatedCostKrw = estimateAiCostKrw(
        request.model.tier,
        inputTokens,
        outputTokens,
        cached,
      );

      return {
        text,
        modelId: request.model.modelId,
        inputTokens,
        outputTokens,
        estimatedCostKrw,
        cached,
        provider: "gemini",
      };
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`GEMINI_TIMEOUT: ${timeoutMs}ms 제한 시간을 초과했습니다.`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}
