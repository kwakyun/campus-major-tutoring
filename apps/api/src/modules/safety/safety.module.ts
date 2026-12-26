import { Module } from "@nestjs/common";
import { SafetyController } from "./safety.controller";

/**
 * V5-0 계약 동결 뼈대 모듈. V5-C 트랙에서 서비스·저장소·앵커 어댑터를 확장한다.
 */
@Module({
  controllers: [SafetyController],
})
export class SafetyModule {}
