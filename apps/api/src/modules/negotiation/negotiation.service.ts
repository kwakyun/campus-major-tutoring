import { Inject, Injectable, OnModuleInit, Optional } from "@nestjs/common";
import { BookingCreatedEvent, DomainEventBus } from "../../common/domain-events";
import { DomainError } from "../../common/errors";
import { ResettableForTest } from "../../common/resettable";
import { SessionUser } from "../auth/session-user";
import { USER_REPOSITORY, UserRepositoryPort } from "../auth/user.repository.port";
import { CourseService } from "../course/course.service";
import { NEGOTIATION_REPOSITORY, NegotiationRepositoryPort } from "./negotiation.repository.port";
import {
  ChatMessageRecord,
  ChatReadStateRecord,
  ConversationRecord,
  ConversationSummary,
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
    @Inject(NEGOTIATION_REPOSITORY) private readonly repo: NegotiationRepositoryPort,
    private readonly courses: CourseService,
    private readonly events: DomainEventBus,
    @Optional() @Inject(USER_REPOSITORY) private readonly users?: UserRepositoryPort,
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
    this.repo.markAgreed(event.conversationId, event.bookingId);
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
    const conv = this.repo.createConversation(
      course.id,
      course.tutorId,
      user.userId,
      body.learningRequestId,
      course.learningGoal,
    );
    // 방을 연 학습자는 생성 시점을 읽음으로 기록
    this.repo.markRead(conv.id, user.userId, conv.updatedAt);
    return conv;
  }

  async listMine(user: SessionUser): Promise<ConversationSummary[]> {
    const convs = this.repo.listConversationsByUser(user.userId);
    const summaries = await Promise.all(
      convs.map(async (conv) => {
        const isTutor = conv.tutorId === user.userId;
        const counterpartId = isTutor ? conv.learnerId : conv.tutorId;
        const counterpartRole: "learner" | "tutor" = isTutor ? "learner" : "tutor";

        let counterpartName = `${counterpartRole === "tutor" ? "튜터" : "학습자"}-${counterpartId.slice(-4)}`;
        if (this.users) {
          const userRecord = await this.users.findById(counterpartId);
          if (userRecord?.displayName) {
            counterpartName = userRecord.displayName;
          }
        }

        let courseTitle = conv.courseTitle ?? null;
        if (!courseTitle) {
          try {
            courseTitle = this.courses.getPublished(conv.courseId).learningGoal;
          } catch {
            courseTitle = "1:1 전공 수업";
          }
        }

        const messages = this.repo.getMessages(conv.id);
        const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
        const readState = this.repo.getReadState(conv.id, user.userId);
        const lastReadMs = readState ? Date.parse(readState.lastReadAt) : 0;

        const unreadCount = messages.filter((m) => {
          if (m.senderId === user.userId) return false;
          return Date.parse(m.createdAt) > lastReadMs;
        }).length;

        const proposal = conv.currentProposalId ? this.repo.getProposal(conv.currentProposalId) : undefined;

        return {
          ...conv,
          courseTitle,
          counterpartId,
          counterpartName,
          counterpartRole,
          lastMessageText: lastMsg?.text ?? null,
          lastMessageAt: lastMsg?.createdAt ?? conv.updatedAt,
          unreadCount,
          currentProposalSummary: proposal
            ? {
                id: proposal.id,
                version: proposal.version,
                agreedPriceAmount: proposal.agreedPriceAmount,
                totalMinutes: proposal.totalMinutes,
                scheduledStart: proposal.scheduledStart,
                status: proposal.status,
                agreedByLearner: proposal.agreedByLearner,
                agreedByTutor: proposal.agreedByTutor,
              }
            : null,
        };
      }),
    );

    return summaries.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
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
    const msg = this.repo.addMessage(id, user.userId, role, text);
    this.repo.markRead(id, user.userId, msg.createdAt);
    return msg;
  }

  markRead(user: SessionUser, id: string): ChatReadStateRecord {
    this.requireParticipant(id, user.userId);
    return this.repo.markRead(id, user.userId);
  }

  createProposal(user: SessionUser, id: string, body: CreateProposalInput): ProposalRecord {
    const conv = this.requireParticipant(id, user.userId);
    const proposal = this.repo.createProposal(id, user.userId, conv.tutorId === user.userId, body);
    this.repo.markRead(id, user.userId, proposal.createdAt);
    return proposal;
  }

  agreeProposal(user: SessionUser, id: string, proposalId: string): ProposalRecord {
    const conv = this.requireParticipant(id, user.userId);
    const proposal = this.repo.getProposal(proposalId);
    if (!proposal || proposal.conversationId !== id) {
      throw new DomainError("NOT_FOUND", "해당 협의방의 제안서를 찾을 수 없습니다.");
    }
    const updated = this.repo.agreeProposal(proposalId, user.userId, conv.tutorId === user.userId);
    this.repo.markRead(id, user.userId);
    return updated;
  }

  /** booking 모듈용 읽기 전용 조회. */
  findProposal(proposalId: string): ProposalRecord | undefined {
    return this.repo.getProposal(proposalId);
  }
}
