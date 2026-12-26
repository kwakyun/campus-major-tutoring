import { Body, Controller, Get, Param, Put, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { TimeWindow } from "../course/course.types";
import { AvailabilityService } from "./availability.service";

/** 교육자 본인 가능 시간 관리. */
@Controller("tutor/availability")
export class TutorAvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Put()
  @UseGuards(SessionGuard)
  async setMine(@CurrentUser() user: SessionUser, @Body() body: { windows: TimeWindow[] }) {
    return { windows: await this.availability.setMine(user, body?.windows) };
  }

  @Get()
  @UseGuards(SessionGuard)
  async getMine(@CurrentUser() user: SessionUser) {
    return { windows: await this.availability.getWindows(user.userId) };
  }
}

/** 다른 교육자의 가능 시간은 일정 조율 목적으로만 공개한다(실명·연락처 없음). */
@Controller("tutors")
export class TutorPublicAvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get(":id/availability")
  async getPublic(@Param("id") id: string) {
    return { tutorId: id, windows: await this.availability.getWindows(id) };
  }
}
