import { Module } from "@nestjs/common";
import { BookingModule } from "../booking/booking.module";
import { CourseModule } from "../course/course.module";
import { MatchingModule } from "../matching/matching.module";
import { ReviewsModule } from "../reviews/reviews.module";
import { VerificationsModule } from "../verifications/verifications.module";
import { AdminAuditRepository } from "./admin-audit.repository";
import { ADMIN_AUDIT_REPOSITORY } from "./admin-audit.repository.port";
import { AdminController } from "./admin.controller";
import { AdminService } from "./admin.service";

@Module({
  imports: [VerificationsModule, CourseModule, BookingModule, ReviewsModule, MatchingModule],
  controllers: [AdminController],
  providers: [
    AdminAuditRepository,
    {
      provide: ADMIN_AUDIT_REPOSITORY,
      useExisting: AdminAuditRepository,
    },
    AdminService,
  ],
  exports: [AdminService, ADMIN_AUDIT_REPOSITORY],
})
export class AdminModule {}
