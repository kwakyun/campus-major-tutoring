import { Module } from "@nestjs/common";
import { ReferenceModule } from "../reference/reference.module";
import { SubscriptionModule } from "../subscription/subscription.module";
import { CurriculumAiController } from "./curriculum-ai.controller";
import { CurriculumDraftService } from "./curriculum-draft.service";

@Module({
  imports: [ReferenceModule, SubscriptionModule],
  controllers: [CurriculumAiController],
  providers: [CurriculumDraftService],
})
export class CurriculumAiModule {}
