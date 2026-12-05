import { Injectable, OnModuleInit } from "@nestjs/common";
import { BookingCreatedEvent, DomainEventBus } from "../../common/domain-events";
import { DomainError } from "../../common/errors";
import { ResettableForTest } from "../../common/resettable";
import { SessionUser } from "../auth/session-user";
import { CourseService } from "../course/course.service";
import { NegotiationRepository } from "./negotiation.repository";
import {
  ChatMessageRecord,
  ConversationRecord,
  CreateConversationInput,
  CreateProposalInput,
  ProposalRecord,
} from "./negotiation.types";

/** 협의(대화·제안서) 도메인 서비스. 협의방 상태는 이 모듈만 바꾼다. */
@Injectable()
export class NegotiationService implements OnModuleInit, ResettableForTest {
  /** IMP-05-R5: 같은 eventId가 다시 와도 한 번만 처리한다. */
  private readonly handledEventIds = new Set<string>();

  constructor(
    private readonly repo: NegotiationRepository,
    private readonly courses: CourseService,
    private readonly events: DomainEventBus,
  ) {}

  resetForTest(): void {
    this.handledEventIds.clear();
  }

  onModuleInit(): void {
    this.events.subscribe<BookingCreatedEvent>("BookingCreated", (event) => this.onBookingCreated(event));
  }

  /** IMP-05-R2: 예약이 생기면 협의방을 agreed로 바꾸고 시스템 메시지 1개를 남긴다. */
  onBookingCreated(event: BookingCreatedEvent): void {
    if (this.handledEventIds.has(event.eventId)) return;
    this.handledEventIds.add(event.eventId);
    this.repo.markAgreed(event.conversationId);
    this.repo.addMessage(
      event.conversationId,
      "system",
      "system",
      `📅 수업 예약이 완료되었습니다(예약번호: ${event.bookingId}). 결제를 진행해주세요.`,
    );
  }

  createConversation(user: SessionUser, body: CreateConversationInput): ConversationRecord {
    if (!user.roles.includes("learner")) {
      throw new DomainError("FORBIDDEN", "학습자 계정으로 협의를 시작해주세요.");
    }
    const course = this.courses.getPublished(body?.courseId);
    return this.repo.createConversation(course.id, course.tutorId, user.userId, body.learningRequestId);
  }

  listMine(user: SessionUser): ConversationRecord[] {
    return this.repo.listConversationsByUser(user.userId);
  }

  /** 협의방이 있고 요청자가 당사자인지 확인한다. */
  requireParticipant(conversationId: string, userId: string): ConversationRecord {
    const conv = this.repo.getConversation(conversationId);
    if (!conv) throw new DomainError("NOT_FOUND", "협의방을 찾을 수 없습니다.");
    if (conv.learnerId !== userId && conv.tutorId !== userId) {
      throw new DomainError("FORBIDDEN", "해당 협의방에 접근할 권한이 없습니다.");
    }
    return conv;
  }

  getDetail(user: SessionUser, id: string): { conversation: ConversationRecord; currentProposal: ProposalRecord | null } {
    const conv = this.requireParticipant(id, user.userId);
    const currentProposal = conv.currentProposalId ? (this.repo.getProposal(conv.currentProposalId) ?? null) : null;
    return { conversation: conv, currentProposal };
  }

  getMessages(user: SessionUser, id: string): ChatMessageRecord[] {
    this.requireParticipant(id, user.userId);
    return this.repo.getMessages(id);
  }

  sendMessage(user: SessionUser, id: string, text: string): ChatMessageRecord {
    const conv = this.requireParticipant(id, user.userId);
    const role = conv.tutorId === user.userId ? "tutor" : "learner";
    return this.repo.addMessage(id, user.userId, role, text);
  }

  createProposal(user: SessionUser, id: string, body: CreateProposalInput): ProposalRecord {
    const conv = this.requireParticipant(id, user.userId);
    return this.repo.createProposal(id, user.userId, conv.tutorId === user.userId, body);
  }

  agreeProposal(user: SessionUser, id: string, proposalId: string): ProposalRecord {
    const conv = this.requireParticipant(id, user.userId);
    const proposal = this.repo.getProposal(proposalId);
    if (!proposal || proposal.conversationId !== id) {
      throw new DomainError("NOT_FOUND", "해당 협의방의 제안서를 찾을 수 없습니다.");
    }
    return this.repo.agreeProposal(proposalId, user.userId, conv.tutorId === user.userId);
  }

  /** booking 모듈용 읽기 전용 조회. */
  findProposal(proposalId: string): ProposalRecord | undefined {
    return this.repo.getProposal(proposalId);
  }
}
