import { Body, Controller, Get, Headers, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { CurrentUser } from "../auth/current-user.decorator";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { NegotiationService } from "./negotiation.service";
import { CreateConversationInput, CreateProposalInput, SendMessageInput } from "./negotiation.types";

@Controller("conversations")
@UseGuards(SessionGuard)
export class NegotiationController {
  constructor(private readonly negotiation: NegotiationService) {}

  @Post()
  async createConversation(@CurrentUser() user: SessionUser, @Body() body: CreateConversationInput) {
    return this.negotiation.createConversation(user, body);
  }

  @Get()
  async listMyConversations(@CurrentUser() user: SessionUser) {
    return this.negotiation.listMine(user);
  }

  @Get(":id")
  async getConversation(@CurrentUser() user: SessionUser, @Param("id") id: string) {
    return this.negotiation.getDetail(user, id);
  }

  @Get(":id/messages")
  async getMessages(@CurrentUser() user: SessionUser, @Param("id") id: string) {
    return this.negotiation.getMessages(user, id);
  }

  @Post(":id/messages")
  async sendMessage(
    @CurrentUser() user: SessionUser,
    @Param("id") id: string,
    @Body() body: SendMessageInput,
    @Headers("x-device-id") deviceId?: string,
    @Headers("x-forwarded-for") forwardedFor?: string,
    @Req() req?: Request,
  ) {
    const firstForwardedIp = forwardedFor?.split(",")[0]?.trim();
    await this.negotiation.observeUserSignal(user.userId, {
      deviceId,
      clientIp: firstForwardedIp || req?.ip || undefined,
      explicitForwardedIp: Boolean(firstForwardedIp),
    });
    return this.negotiation.sendMessage(user, id, body?.text);
  }

  @Post(":id/read")
  async markRead(@CurrentUser() user: SessionUser, @Param("id") id: string) {
    return this.negotiation.markRead(user, id);
  }

  @Post(":id/proposals")
  async createProposal(
    @CurrentUser() user: SessionUser,
    @Param("id") id: string,
    @Body() body: CreateProposalInput,
    @Headers("x-device-id") deviceId?: string,
    @Headers("x-forwarded-for") forwardedFor?: string,
    @Req() req?: Request,
  ) {
    const firstForwardedIp = forwardedFor?.split(",")[0]?.trim();
    await this.negotiation.observeUserSignal(user.userId, {
      deviceId,
      clientIp: firstForwardedIp || req?.ip || undefined,
      explicitForwardedIp: Boolean(firstForwardedIp),
    });
    return this.negotiation.createProposal(user, id, body);
  }

  @Post(":id/proposals/:proposalId/agree")
  async agreeProposal(
    @CurrentUser() user: SessionUser,
    @Param("id") id: string,
    @Param("proposalId") proposalId: string,
    @Headers("x-device-id") deviceId?: string,
    @Headers("x-forwarded-for") forwardedFor?: string,
    @Req() req?: Request,
  ) {
    const firstForwardedIp = forwardedFor?.split(",")[0]?.trim();
    await this.negotiation.observeUserSignal(user.userId, {
      deviceId,
      clientIp: firstForwardedIp || req?.ip || undefined,
      explicitForwardedIp: Boolean(firstForwardedIp),
    });
    return this.negotiation.agreeProposal(user, id, proposalId);
  }
}
