import { Module } from "@nestjs/common";
import { DiscoveryModule } from "@nestjs/core";
import { TestSupportController } from "./test-support.controller";

@Module({
  imports: [DiscoveryModule],
  controllers: [TestSupportController],
})
export class TestSupportModule {}

/** 명세서 1.6 T-R2: 테스트 전용 경로는 APP_ENV=local일 때만 등록한다. */
export function testSupportModules() {
  return (process.env.APP_ENV ?? "local") === "local" ? [TestSupportModule] : [];
}
