import { Module } from "@nestjs/common";
import { CommonModule } from "./common/common.module";
import { AdminModule } from "./modules/admin/admin.module";
import { AiStudioModule } from "./modules/ai-studio/ai-studio.module";
import { AuthModule } from "./modules/auth/auth.module";
import { AvailabilityModule } from "./modules/availability/availability.module";
import { BadgeLedgerModule } from "./modules/badge-ledger/badge-ledger.module";
import { BillingModule } from "./modules/billing/billing.module";
import { BookingModule } from "./modules/booking/booking.module";
import { ClassroomModule } from "./modules/classroom/classroom.module";
import { CourseModule } from "./modules/course/course.module";
import { CurriculumAiModule } from "./modules/curriculum-ai/curriculum-ai.module";
import { HealthController } from "./modules/health/health.controller";
import { IdentityModule } from "./modules/identity/identity.module";
import { MatchingModule } from "./modules/matching/matching.module";
import { NegotiationModule } from "./modules/negotiation/negotiation.module";
import { RecommendationsModule } from "./modules/recommendations/recommendations.module";
import { ReferenceModule } from "./modules/reference/reference.module";
import { ReviewsModule } from "./modules/reviews/reviews.module";
import { SafetyModule } from "./modules/safety/safety.module";
import { SubscriptionModule } from "./modules/subscription/subscription.module";
import { testSupportModules } from "./modules/test-support/test-support.module";
import { VerificationsModule } from "./modules/verifications/verifications.module";

/**
 * 모듈형 모놀리스 진입점.
 * 모듈 간 호출 규칙(IMP-02-R2): 다른 모듈의 저장소·컨트롤러를 import하지 않고, export된 서비스만 쓴다.
 */
@Module({
  imports: [
    AuthModule,
    CommonModule,
    ReferenceModule,
    AvailabilityModule,
    CourseModule,
    CurriculumAiModule,
    AiStudioModule,
    BadgeLedgerModule,
    SubscriptionModule,
    VerificationsModule,
    IdentityModule,
    MatchingModule,
    RecommendationsModule,
    BillingModule,
    NegotiationModule,
    BookingModule,
    SafetyModule,
    ClassroomModule,
    ReviewsModule,
    AdminModule,
    ...testSupportModules(),
  ],
  controllers: [HealthController],
})
export class AppModule {}
