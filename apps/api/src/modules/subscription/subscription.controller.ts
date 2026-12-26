import { Body, Controller, Get, HttpCode, Post, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { RequireRoles, RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { PaymentMethod } from "../billing/payment-gateway.port";
import { SubscriptionService } from "./subscription.service";

@Controller("tutor/subscription")
@UseGuards(SessionGuard, RolesGuard)
@RequireRoles("tutor")
export class SubscriptionController {
  constructor(private readonly subscriptions: SubscriptionService) {}

  @Get()
  async getMine(@CurrentUser() user: SessionUser) {
    return this.subscriptions.getMine(user.userId);
  }

  @Post("subscribe")
  @HttpCode(200)
  async subscribe(
    @CurrentUser() user: SessionUser,
    @Body() body?: { paymentMethod?: PaymentMethod },
  ) {
    return this.subscriptions.subscribePro(user.userId, body?.paymentMethod);
  }

  @Post("cancel")
  @HttpCode(200)
  async cancel(@CurrentUser() user: SessionUser) {
    return this.subscriptions.cancelSubscription(user.userId);
  }
}
