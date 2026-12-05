import { Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { DiscoveryService } from "@nestjs/core";
import { isResettable } from "../../common/resettable";

/**
 * 블랙박스 테스트 지원 경로 (명세서 1.6). TestSupportModule은 APP_ENV=local일 때만 등록된다(T-R2).
 */
@Controller("internal/test")
export class TestSupportController {
  constructor(private readonly discovery: DiscoveryService) {}

  /** T-R1: 상태를 가진 모든 provider를 시드 상태로 되돌린다. */
  @Post("reset")
  @HttpCode(HttpStatus.NO_CONTENT)
  reset(): void {
    for (const wrapper of this.discovery.getProviders()) {
      if (isResettable(wrapper.instance)) wrapper.instance.resetForTest();
    }
  }

  /** T-R3: 처리되지 않은 예외를 일부러 발생시킨다(IMP-02-R8 검증용). */
  @Get("error")
  error(): never {
    throw new Error("test-support: intentional failure");
  }
}
