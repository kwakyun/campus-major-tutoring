import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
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
  createConversation(@CurrentUser() user: SessionUser, @Body() body: CreateConversationInput) {
    return this.negotiation.createConversation(user, body);
  }

  @Get()
  listMyConversations(@CurrentUser() user: SessionUser) {
    return this.negotiation.listMine(user);
  }

  @Get(":id")
  getConversation(@CurrentUser() user: SessionUser, @Param("id") id: string) {
    return this.negotiation.getDetail(user, id);
  }

  @Get(":id/messages")
  getMessages(@CurrentUser() user: SessionUser, @Param("id") id: string) {
    return this.negotiation.getMessages(user, id);
  }

  @Post(":id/messages")
  sendMessage(@CurrentUser() user: SessionUser, @Param("id") id: string, @Body() body: SendMessageInput) {
    return this.negotiation.sendMessage(user, id, body?.text);
  }

  @Post(":id/read")
  markRead(@CurrentUser() user: SessionUser, @Param("id") id: string) {
    return this.negotiation.markRead(user, id);
  }

  @Post(":id/proposals")
  createProposal(@CurrentUser() user: SessionUser, @Param("id") id: string, @Body() body: CreateProposalInput) {
    return this.negotiation.createProposal(user, id, body);
  }

  @Post(":id/proposals/:proposalId/agree")
  agreeProposal(@CurrentUser() user: SessionUser, @Param("id") id: string, @Param("proposalId") proposalId: string) {
    return this.negotiation.agreeProposal(user, id, proposalId);
  }
}
