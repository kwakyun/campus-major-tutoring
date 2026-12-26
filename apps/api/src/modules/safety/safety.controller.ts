import { Controller, Get, NotImplementedException, Post } from "@nestjs/common";

/**
 * V5-0 계약 동결 501 스텁 컨트롤러 (safety 도메인 9개 경로).
 * V5-C 트랙(v5-c-trust-safety-checkin)에서 실제 구현으로 교체한다.
 */
@Controller()
export class SafetyController {
  @Post("bookings/:id/check-ins")
  submitCheckIn(): never {
    throw new NotImplementedException("V5-C 트랙에서 구현");
  }

  @Get("bookings/:id/check-ins/status")
  getCheckInStatus(): never {
    throw new NotImplementedException("V5-C 트랙에서 구현");
  }

  @Post("sessions/:id/completion-confirmations")
  submitCompletionConfirmation(): never {
    throw new NotImplementedException("V5-C 트랙에서 구현");
  }

  @Get("bookings/:id/completion-status")
  getCompletionStatus(): never {
    throw new NotImplementedException("V5-C 트랙에서 구현");
  }

  @Post("bookings/:id/change-requests")
  createChangeRequest(): never {
    throw new NotImplementedException("V5-C 트랙에서 구현");
  }

  @Get("bookings/:id/change-requests")
  listChangeRequests(): never {
    throw new NotImplementedException("V5-C 트랙에서 구현");
  }

  @Post("bookings/:id/change-requests/:requestId/decision")
  decideChangeRequest(): never {
    throw new NotImplementedException("V5-C 트랙에서 구현");
  }

  @Get("admin/safety-queue")
  listSafetyQueue(): never {
    throw new NotImplementedException("V5-C 트랙에서 구현");
  }

  @Post("admin/safety-queue/:id/resolve")
  resolveSafetyQueueItem(): never {
    throw new NotImplementedException("V5-C 트랙에서 구현");
  }
}
