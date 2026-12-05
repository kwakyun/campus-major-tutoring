import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from "@nestjs/common";
import type { Request, Response } from "express";
import { codeForHttpStatus, DomainError } from "./errors";

export const INTERNAL_ERROR_MESSAGE = "일시적인 오류가 발생했습니다. 잠시 후 다시 시도해주세요.";

/**
 * 모든 예외를 openapi.yaml Error 스키마({ code, message, requestId })로 통일한다.
 * 오류 코드와 HTTP 상태는 common/errors.ts의 대응표 하나로만 정한다(IMP-02-R4).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();
    const requestId = request.requestId ?? "unknown";

    if (exception instanceof DomainError) {
      response.status(exception.httpStatus).json({ code: exception.code, message: exception.message, requestId });
      return;
    }

    if (exception instanceof HttpException && exception.getStatus() < 500) {
      const status = exception.getStatus();
      response.status(status).json({ code: codeForHttpStatus(status), message: exception.message, requestId });
      return;
    }

    // IMP-02-R8: 처리되지 않은 오류는 내부 정보를 노출하지 않고 requestId로만 추적한다.
    // eslint-disable-next-line no-console
    console.error(`[requestId=${requestId}]`, exception);
    response.status(500).json({ code: "INTERNAL_ERROR", message: INTERNAL_ERROR_MESSAGE, requestId });
  }
}
