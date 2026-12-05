import { Body, Controller, Get, Headers, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { CourseService } from "./course.service";
import { CreateCourseInput, UpdateCourseInput } from "./courses.repository";

@Controller()
export class CoursesController {
  constructor(private readonly courses: CourseService) {}

  @Get("courses")
  listPublic(@Query("subject") subjectId?: string, @Query("lifeZoneId") lifeZoneId?: string, @Query("cursor") cursor?: string) {
    return this.courses.listPublic({ subjectId, lifeZoneId, cursor });
  }

  @Get("courses/:id")
  getPublicDetail(@Param("id") id: string) {
    return this.courses.getPublished(id);
  }

  /** 교육자 본인의 전체 수업 목록(draft 포함). */
  @Get("tutor/courses")
  @UseGuards(SessionGuard)
  listMine(@CurrentUser() user: SessionUser) {
    return this.courses.listMine(user);
  }

  @Post("tutor/courses")
  @UseGuards(SessionGuard)
  create(@CurrentUser() user: SessionUser, @Body() body: CreateCourseInput, @Headers("idempotency-key") idempotencyKey?: string) {
    return this.courses.create(user, body, idempotencyKey);
  }

  /** 부분 수정 + 상태 전이(draft/pending_review/published/unpublished). */
  @Patch("tutor/courses/:id")
  @UseGuards(SessionGuard)
  update(@Param("id") id: string, @CurrentUser() user: SessionUser, @Body() body: UpdateCourseInput) {
    return this.courses.update(user, id, body);
  }

  /** 소유자만 복제할 수 있다. */
  @Post("tutor/courses/:courseId/versions")
  @UseGuards(SessionGuard)
  cloneVersion(@Param("courseId") courseId: string, @CurrentUser() user: SessionUser, @Body() body: { clonedFromCourseId?: string | null }) {
    return this.courses.cloneVersion(user, courseId, body?.clonedFromCourseId ?? null);
  }

  @Get("tutor/courses/:courseId/versions")
  @UseGuards(SessionGuard)
  listVersions(@Param("courseId") courseId: string, @CurrentUser() user: SessionUser) {
    return this.courses.listVersions(user, courseId);
  }
}
