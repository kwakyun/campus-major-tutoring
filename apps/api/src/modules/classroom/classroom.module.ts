import { Module } from "@nestjs/common";
import { ClassroomController } from "./classroom.controller";

/**
 * V5-0 계약 동결 뼈대 모듈. V5-D 트랙에서 서비스·저장소·스토리지 모듈을 확장한다.
 */
@Module({
  controllers: [ClassroomController],
})
export class ClassroomModule {}
