/**
 * 오류 코드와 HTTP 상태 대응표 (명세서 IMP-02 3.2).
 * packages/contracts/openapi.yaml의 Error 스키마가 원본이며, scripts/check-contract.mjs가 둘의 일치를 검사한다.
 */
export const HTTP_STATUS_BY_CODE = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  STALE_PROPOSAL: 409,
  SCHEDULE_CONFLICT: 409,
  CONDITION_NOT_MET: 409,
  CONFLICT: 409,
  IDEMPOTENCY_KEY_CONFLICT: 409,
  SELF_DEALING_NOT_ALLOWED: 403,
  PAYMENT_AMOUNT_MISMATCH: 409,
  PAYMENT_RECONCILIATION_REQUIRED: 409,
  AI_QUOTA_EXCEEDED: 429,
  CHECKIN_CODE_INVALID: 400,
  CHECKIN_WINDOW_CLOSED: 409,
  CHECKIN_ALREADY_RECORDED: 409,
  CHECKIN_TOO_EARLY: 409,
  CONTACT_INFO_BLOCKED: 422,
  ROOM_LOCKED: 403,
  ROOM_ARCHIVED: 409,
  ROOM_FROZEN: 409,
  FILE_TOO_LARGE: 413,
  ROOM_STORAGE_QUOTA_EXCEEDED: 413,
  UNSUPPORTED_FILE_TYPE: 415,
  FILE_TYPE_MISMATCH: 415,
  MATCHING_RESTRICTED: 409,
  CHANGE_REQUEST_NOT_PENDING: 409,
  INTERNAL_ERROR: 500,
} as const;

export type ErrorCode = keyof typeof HTTP_STATUS_BY_CODE;

/** 업무 규칙 위반. HTTP 상태는 code로 정해지며 호출부가 따로 지정하지 않는다(IMP-02-R4). */
export class DomainError extends Error {
  public readonly httpStatus: number;

  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
    this.httpStatus = HTTP_STATUS_BY_CODE[code];
  }
}

/** 프레임워크 예외의 HTTP 상태를 오류 코드로 바꾼다. */
export function codeForHttpStatus(status: number): ErrorCode {
  switch (status) {
    case 401:
      return "UNAUTHENTICATED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 409:
      return "CONDITION_NOT_MET";
    default:
      return status >= 500 ? "INTERNAL_ERROR" : "VALIDATION_ERROR";
  }
}
