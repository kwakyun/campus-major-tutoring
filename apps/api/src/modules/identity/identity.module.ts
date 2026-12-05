import { Module } from "@nestjs/common";
import { CourseModule } from "../course/course.module";
import { VerificationsModule } from "../verifications/verifications.module";
import { TutorProfileController } from "./tutor-profile.controller";
import { TutorProfileRepository } from "./tutor-profile.repository";
import { TutorProfileService } from "./tutor-profile.service";

@Module({
  imports: [VerificationsModule, CourseModule],
  controllers: [TutorProfileController],
  providers: [TutorProfileRepository, TutorProfileService],
})
export class IdentityModule {}
