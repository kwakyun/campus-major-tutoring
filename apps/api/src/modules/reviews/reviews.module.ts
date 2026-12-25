import { Global, Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { BookingModule } from "../booking/booking.module";
import { PgReviewRepository } from "./pg-review.repository";
import { InMemoryReviewRepository } from "./review.repository";
import { REVIEW_REPOSITORY, type ReviewRepositoryPort } from "./review.repository.port";
import { ReviewsController } from "./reviews.controller";
import { ReviewsService } from "./reviews.service";

@Global()
@Module({
  imports: [PgPersistenceModule, BookingModule],
  controllers: [ReviewsController],
  providers: [
    InMemoryReviewRepository,
    PgReviewRepository,
    {
      provide: REVIEW_REPOSITORY,
      useFactory: (
        memoryRepo: InMemoryReviewRepository,
        pgRepo: PgReviewRepository,
      ): ReviewRepositoryPort =>
        selectPersistenceAdapter<ReviewRepositoryPort>(memoryRepo, pgRepo),
      inject: [InMemoryReviewRepository, PgReviewRepository],
    },
    ReviewsService,
  ],
  exports: [REVIEW_REPOSITORY, ReviewsService],
})
export class ReviewsModule {}
