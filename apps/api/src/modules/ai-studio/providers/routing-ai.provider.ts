import { Injectable } from "@nestjs/common";
import type {
  AiGenerateRequest,
  AiGenerateResult,
  AiProviderMode,
  AiProviderPort,
} from "../../../common/ports/ai-provider.port";
import { resolveAiProviderMode } from "./ai-provider.utils";
import { DisabledAiProvider } from "./disabled-ai.provider";
import { GeminiAiProvider } from "./gemini-ai.provider";
import { StubAiProvider } from "./stub-ai.provider";

/**
 * 환경변수 AI_PROVIDER_MODE(disabled | stub | gemini)에 따라 실제 구현체로 라우팅한다.
 * - 기본값은 disabled (외부 호출 0).
 * - gemini 모드여도 GEMINI_API_KEY가 없으면 disabled와 동일하게 동작한다.
 */
@Injectable()
export class RoutingAiProvider implements AiProviderPort {
  private readonly disabledProvider = new DisabledAiProvider();
  private readonly stubProvider = new StubAiProvider();
  private readonly geminiProvider = new GeminiAiProvider();

  private activeProvider(): AiProviderPort {
    const mode = resolveAiProviderMode();
    if (mode === "stub") return this.stubProvider;
    if (mode === "gemini" && this.geminiProvider.isLive()) return this.geminiProvider;
    return this.disabledProvider;
  }

  get mode(): AiProviderMode {
    const requested = resolveAiProviderMode();
    if (requested === "gemini" && !this.geminiProvider.isLive()) {
      return "disabled";
    }
    return requested;
  }

  isLive(): boolean {
    return this.activeProvider().isLive();
  }

  generate(request: AiGenerateRequest): Promise<AiGenerateResult> {
    return this.activeProvider().generate(request);
  }
}
