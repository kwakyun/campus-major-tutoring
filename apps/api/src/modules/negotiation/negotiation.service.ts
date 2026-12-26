import { Inject, Injectable, OnModuleInit, Optional } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { assertNoContactInfo } from "../../common/contact-filter/contact-filter";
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
  async onBookingCreated(event: BookingCreatedEvent): Promise<void> {
    if (this.handledEventIds.has(event.eventId)) return;
    this.handledEventIds.add(event.eventId);
    await this.repo.markAgreed(event.conversationId, event.bookingId);
    await this.repo.addMessage(
      event.conversationId,
      "system",
      "system",
      `📅 수업 예약이 완료되었습니다(예약번호: ${event.bookingId}). 결제를 진행해주세요.`,
    );
  }

  async createConversation(
    user: SessionUser,
    body: CreateConversationInput,
  ): Promise<ConversationRecord> {
    if (!user.roles.includes("learner")) {
      throw new DomainError("FORBIDDEN", "학습자 계정으로 협의를 시작해주세요.");
    }
    const course = await this.courses.getPublished(body?.courseId);
    const conv = await this.repo.createConversation(
      course.id,
      course.tutorId,
      user.userId,
      body.learningRequestId,
      course.learningGoal,
    );
    // 방을 연 학습자는 생성 시점을 읽음으로 기록
    await this.repo.markRead(conv.id, user.userId, conv.updatedAt);
    return conv;
  }

  async listMine(user: SessionUser): Promise<ConversationSummary[]> {
    const convs = await this.repo.listConversationsByUser(user.userId);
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
            courseTitle = (await this.courses.getPublished(conv.courseId)).learningGoal;
          } catch {
            courseTitle = "1:1 전공 수업";
          }
        }

        const [messages, readState, proposal] = await Promise.all([
          this.repo.getMessages(conv.id),
          this.repo.getReadState(conv.id, user.userId),
          conv.currentProposalId
            ? this.repo.getProposal(conv.currentProposalId)
            : Promise.resolve(undefined),
        ]);
        const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
        const lastReadMs = readState ? Date.parse(readState.lastReadAt) : 0;

        const unreadCount = messages.filter((m) => {
          if (m.senderId === user.userId) return false;
          return Date.parse(m.createdAt) > lastReadMs;
        }).length;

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
  async requireParticipant(conversationId: string, userId: string): Promise<ConversationRecord> {
    const conv = await this.repo.getConversation(conversationId);
    if (!conv) throw new DomainError("NOT_FOUND", "협의방을 찾을 수 없습니다.");
    if (conv.learnerId !== userId && conv.tutorId !== userId) {
      throw new DomainError("FORBIDDEN", "해당 협의방에 접근할 권한이 없습니다.");
    }
    return conv;
  }

  async getDetail(
    user: SessionUser,
    id: string,
  ): Promise<{ conversation: ConversationRecord; currentProposal: ProposalRecord | null }> {
    const conv = await this.requireParticipant(id, user.userId);
    const currentProposal = conv.currentProposalId
      ? ((await this.repo.getProposal(conv.currentProposalId)) ?? null)
      : null;
    return { conversation: conv, currentProposal };
  }

  async getMessages(user: SessionUser, id: string): Promise<ChatMessageRecord[]> {
    await this.requireParticipant(id, user.userId);
    return this.repo.getMessages(id);
  }

  async sendMessage(user: SessionUser, id: string, text: string): Promise<ChatMessageRecord> {
    const conv = await this.requireParticipant(id, user.userId);
    assertNoContactInfo(text);
    const role = conv.tutorId === user.userId ? "tutor" : "learner";
    const msg = await this.repo.addMessage(id, user.userId, role, text);
    await this.repo.markRead(id, user.userId, msg.createdAt);
    return msg;
  }

  async observeUserSignal(
    userId: string,
    meta: { deviceId?: string; clientIp?: string; explicitForwardedIp?: boolean },
  ): Promise<void> {
    if (!meta.deviceId && !meta.clientIp) return;
    await this.events.publish({
      eventType: "UserSignalObserved",
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      userId,
      deviceId: meta.deviceId,
      clientIp: meta.clientIp,
      explicitForwardedIp: meta.explicitForwardedIp,
    });
  }

  async markRead(user: SessionUser, id: string): Promise<ChatReadStateRecord> {
    await this.requireParticipant(id, user.userId);
    return this.repo.markRead(id, user.userId);
  }

  async createProposal(
    user: SessionUser,
    id: string,
    body: CreateProposalInput,
  ): Promise<ProposalRecord> {
    const conv = await this.requireParticipant(id, user.userId);
    if (body?.location) {
      assertNoContactInfo(body.location);
    }
    if (body?.learningGoal) {
      assertNoContactInfo(body.learningGoal);
    }
    const proposal = await this.repo.createProposal(
      id,
      user.userId,
      conv.tutorId === user.userId,
      body,
    );
    await this.repo.markRead(id, user.userId, proposal.createdAt);
    return proposal;
  }

  async agreeProposal(
    user: SessionUser,
    id: string,
    proposalId: string,
  ): Promise<ProposalRecord> {
    const conv = await this.requireParticipant(id, user.userId);
    const proposal = await this.repo.getProposal(proposalId);
    if (!proposal || proposal.conversationId !== id) {
      throw new DomainError("NOT_FOUND", "해당 협의방의 제안서를 찾을 수 없습니다.");
    }
    const updated = await this.repo.agreeProposal(
      proposalId,
      user.userId,
      conv.tutorId === user.userId,
    );
    await this.repo.markRead(id, user.userId);
    return updated;
  }

  /** booking 모듈용 읽기 전용 조회. */
  async findProposal(proposalId: string): Promise<ProposalRecord | undefined> {
    return this.repo.getProposal(proposalId);
  }
}
