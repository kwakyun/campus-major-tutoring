import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { RequireRoles, RolesGuard } from "../auth/roles.guard";
import type { SessionUser } from "../auth/session-user";
import { SessionGuard } from "../auth/session.guard";
import { ReviewsService } from "./reviews.service";
import type { CreateReviewInput } from "./reviews.types";

@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Post("bookings/:id/reviews")
  @HttpCode(201)
  @UseGuards(SessionGuard, RolesGuard)
  @RequireRoles("learner")
  createReview(
    @Param("id") bookingId: string,
    @CurrentUser() user: SessionUser,
    @Body() body: CreateReviewInput,
  ) {
    return this.reviews.createReview(user, bookingId, body ?? {});
  }

  @Get("courses/:id/reviews")
  listByCourse(@Param("id") courseId: string) {
    return this.reviews.listByCourse(courseId);
  }

  @Get("tutors/:id/reviews")
  listByTutor(@Param("id") tutorId: string) {
    return this.reviews.listByTutor(tutorId);
  }

  @Get("student/reviews")
  @UseGuards(SessionGuard, RolesGuard)
  @RequireRoles("learner")
  listStudentReviews(@CurrentUser() user: SessionUser) {
    return this.reviews.listByLearner(user);
  }

  @Get("tutor/reviews")
  @UseGuards(SessionGuard, RolesGuard)
  @RequireRoles("tutor")
  listTutorReviews(@CurrentUser() user: SessionUser) {
    return this.reviews.listReceivedByTutor(user);
  }
}
