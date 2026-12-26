import { Body, Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { CurrentUser } from "../auth/current-user.decorator";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { ReferenceService } from "../reference/reference.service";
import { SubscriptionService } from "../subscription/subscription.service";
import { CurriculumDraftService } from "./curriculum-draft.service";

/**
 * AI 커리큘럼 초안 생성. 아무것도 저장하지 않으며, 결과는 POST /tutor/courses의 초기값으로 쓴다.
 * Pro 월구독 튜터 전용 기능으로, 무료 튜터 호출 시 403 FORBIDDEN을 반환한다.
 */
@Controller("tutor/courses/curriculum")
export class CurriculumAiController {
  constructor(
    private readonly drafts: CurriculumDraftService,
    private readonly reference: ReferenceService,
    private readonly subscriptions: SubscriptionService,
  ) {}

  @Post("draft")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  async generateDraft(
    @CurrentUser() user: SessionUser,
    @Body()
    body: {
      topic?: string;
      category?: string;
      subjectId?: string;
      sourceMaterial?: string;
      level?: string;
      sessionCount?: number;
    },
  ) {
    if (!user.roles.includes("tutor")) {
      throw new DomainError("FORBIDDEN", "tutor 역할이 필요합니다.");
    }

    await this.subscriptions.requireProPlan(user.userId);

    if (!body?.topic || !body.topic.trim()) {
      throw new DomainError("VALIDATION_ERROR", "topic(가르치고 싶은 분야)을 입력해주세요.");
    }
    if (body.subjectId) this.reference.requireSubject(body.subjectId);

    return this.drafts.generateDraft({
      tutorId: user.userId,
      topic: body.topic,
      category: body.category,
      subjectId: body.subjectId,
      sourceMaterial: body.sourceMaterial,
      level: body.level,
      sessionCount: body.sessionCount,
    });
  }
}
