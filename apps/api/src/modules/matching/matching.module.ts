import { Module } from "@nestjs/common";
import { ReferenceModule } from "../reference/reference.module";
import { AdminMatchingController } from "./admin-matching.controller";
import { LearningRequestsController } from "./learning-requests.controller";
import { LearningRequestsRepository } from "./learning-requests.repository";
import { MatchingService } from "./matching.service";
import { WaitlistEntriesRepository } from "./waitlist-entries.repository";

@Module({
  imports: [ReferenceModule],
  controllers: [LearningRequestsController, AdminMatchingController],
  providers: [LearningRequestsRepository, WaitlistEntriesRepository, MatchingService],
  exports: [MatchingService],
})
export class MatchingModule {}
