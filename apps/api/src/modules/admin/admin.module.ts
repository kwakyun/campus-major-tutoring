import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { BookingModule } from "../booking/booking.module";
import { CourseModule } from "../course/course.module";
import { MatchingModule } from "../matching/matching.module";
import { ReviewsModule } from "../reviews/reviews.module";
import { VerificationsModule } from "../verifications/verifications.module";
import { AdminAuditRepository } from "./admin-audit.repository";
import {
  ADMIN_AUDIT_REPOSITORY,
  type AdminAuditRepositoryPort,
} from "./admin-audit.repository.port";
import { AdminController } from "./admin.controller";
import { AdminService } from "./admin.service";
import { PgAdminAuditRepository } from "./pg-admin-audit.repository";

@Module({
  imports: [
    PgPersistenceModule,
    VerificationsModule,
    CourseModule,
    BookingModule,
    ReviewsModule,
    MatchingModule,
  ],
  controllers: [AdminController],
  providers: [
    AdminAuditRepository,
    PgAdminAuditRepository,
    {
      provide: ADMIN_AUDIT_REPOSITORY,
      useFactory: (
        memoryRepo: AdminAuditRepository,
        pgRepo: PgAdminAuditRepository,
      ): AdminAuditRepositoryPort =>
        selectPersistenceAdapter<AdminAuditRepositoryPort>(memoryRepo, pgRepo),
      inject: [AdminAuditRepository, PgAdminAuditRepository],
    },
    AdminService,
  ],
  exports: [AdminService, ADMIN_AUDIT_REPOSITORY],
})
export class AdminModule {}
