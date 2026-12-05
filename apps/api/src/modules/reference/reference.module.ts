import { Module } from "@nestjs/common";
import { ReferenceController } from "./reference.controller";
import { ReferenceDataRepository } from "./reference-data.repository";
import { ReferenceService } from "./reference.service";

@Module({
  controllers: [ReferenceController],
  providers: [ReferenceDataRepository, ReferenceService],
  exports: [ReferenceService],
})
export class ReferenceModule {}
