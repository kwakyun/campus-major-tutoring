import { Global, Module } from "@nestjs/common";
import { BookingModule } from "../booking/booking.module";
import { InMemoryReviewRepository } from "./review.repository";
import { REVIEW_REPOSITORY } from "./review.repository.port";
import { ReviewsController } from "./reviews.controller";
import { ReviewsService } from "./reviews.service";

@Global()
@Module({
  imports: [BookingModule],
  controllers: [ReviewsController],
  providers: [
    {
      provide: REVIEW_REPOSITORY,
      useClass: InMemoryReviewRepository,
    },
    ReviewsService,
  ],
  exports: [REVIEW_REPOSITORY, ReviewsService],
})
export class ReviewsModule {}
