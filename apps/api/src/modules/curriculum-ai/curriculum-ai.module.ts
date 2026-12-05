import { Module } from "@nestjs/common";
import { ReferenceModule } from "../reference/reference.module";
import { CurriculumAiController } from "./curriculum-ai.controller";
import { CurriculumDraftService } from "./curriculum-draft.service";

@Module({
  imports: [ReferenceModule],
  controllers: [CurriculumAiController],
  providers: [CurriculumDraftService],
})
export class CurriculumAiModule {}
