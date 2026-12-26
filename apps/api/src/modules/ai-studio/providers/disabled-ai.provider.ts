import type {
  AiGenerateRequest,
  AiGenerateResult,
  AiProviderMode,
  AiProviderPort,
} from "../../../common/ports/ai-provider.port";

/**
 * 기본 비활성 AI 프로바이더.
 * 외부 네트워크 호출 0, generate() 호출 시 예외를 던져 호출부가 규칙 기반 폴백을 수행하도록 한다.
 */
export class DisabledAiProvider implements AiProviderPort {
  readonly mode: AiProviderMode = "disabled";

  isLive(): boolean {
    return false;
  }

  async generate(_request: AiGenerateRequest): Promise<AiGenerateResult> {
    throw new Error("AI_PROVIDER_DISABLED: AI 프로바이더가 비활성 상태입니다.");
  }
}
