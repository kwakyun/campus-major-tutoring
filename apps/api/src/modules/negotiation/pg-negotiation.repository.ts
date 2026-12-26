import { Injectable, OnModuleInit } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { DomainError } from "../../common/errors";
import { isPgErrorCode, isUuid, toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type { NegotiationRepositoryPort } from "./negotiation.repository.port";
import type {
  ChatMessageRecord,
  ChatReadStateRecord,
  ConversationRecord,
  CreateProposalInput,
  ProposalRecord,
  ProposalStatus,
  UnitBreakdownItem,
} from "./negotiation.types";

type PgProposalStatus = "ACTIVE" | "SUPERSEDED" | "EXPIRED" | "ACCEPTED";

type ConversationRow = {
  id: string;
  course_id: string | null;
  course_title: string | null;
  learning_request_id: string | null;
  tutor_id: string;
  learner_id: string;
  current_proposal_id: string | null;
  current_version: number;
  booking_id: string | null;
  status: "active" | "agreed" | "closed";
  created_at: Date | string;
  updated_at: Date | string;
}

type ProposalRow = {
  id: string;
  conversation_id: string;
  version: number;
  proposer_id: string;
  status: PgProposalStatus;
  terms_json: Record<string, unknown> | null;
  agreed_by_learner: boolean;
  agreed_by_tutor: boolean;
  scheduled_start: Date | string | null;
  scheduled_end: Date | string | null;
  total_minutes: number | null;
  location: string | null;
  agreed_price_amount: string | number | null;
  learning_goal: string | null;
  unit_breakdown_json: unknown;
  created_at: Date | string;
}

type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_role: "learner" | "tutor" | "system";
  text: string;
  proposal_id: string | null;
  created_at: Date | string;
}

type ReadStateRow = {
  conversation_id: string;
  user_id: string;
  last_read_at: Date | string;
}

function fromPgProposalStatus(status: PgProposalStatus): ProposalStatus {
  switch (status) {
    case "ACCEPTED":
      return "agreed";
    case "SUPERSEDED":
      return "superseded";
    case "EXPIRED":
      return "rejected";
    case "ACTIVE":
    default:
      return "proposed";
  }
}

function parseUnitBreakdown(raw: unknown): UnitBreakdownItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((u): u is UnitBreakdownItem => typeof u === "object" && u !== null && "title" in u)
    .map((u) => ({
      title: String(u.title),
      ...(u.description !== undefined ? { description: String(u.description) } : {}),
    }));
}

function rowToConversation(row: ConversationRow): ConversationRecord {
  return {
    id: row.id,
    courseId: row.course_id ?? "",
    ...(row.course_title ? { courseTitle: row.course_title } : {}),
    ...(row.learning_request_id ? { learningRequestId: row.learning_request_id } : {}),
    tutorId: row.tutor_id,
    learnerId: row.learner_id,
    ...(row.current_proposal_id ? { currentProposalId: row.current_proposal_id } : {}),
    currentVersion: row.current_version ?? 0,
    ...(row.booking_id ? { bookingId: row.booking_id } : {}),
    status: row.status ?? "active",
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function rowToProposal(row: ProposalRow): ProposalRecord {
  const terms = row.terms_json ?? {};
  const scheduledStart = row.scheduled_start
    ? toIsoString(row.scheduled_start)
    : String(terms.scheduledStart ?? "");
  const scheduledEnd = row.scheduled_end
    ? toIsoString(row.scheduled_end)
    : String(terms.scheduledEnd ?? "");
  const totalMinutes = row.total_minutes ?? Number(terms.totalMinutes ?? 0);
  const location = row.location ?? String(terms.location ?? "");
  const agreedPriceAmount =
    row.agreed_price_amount !== null && row.agreed_price_amount !== undefined
      ? Number(row.agreed_price_amount)
      : Number(terms.agreedPriceAmount ?? 0);
  const learningGoal = row.learning_goal ?? String(terms.learningGoal ?? "협의된 학습 목표");
  const unitBreakdown = parseUnitBreakdown(
    Array.isArray(row.unit_breakdown_json) ? row.unit_breakdown_json : terms.unitBreakdown,
  );

  return {
    id: row.id,
    conversationId: row.conversation_id,
    version: row.version,
    proposedBy: row.proposer_id,
    scheduledStart,
    scheduledEnd,
    totalMinutes,
    location,
    agreedPriceAmount,
    learningGoal,
    unitBreakdown,
    agreedByLearner: Boolean(row.agreed_by_learner),
    agreedByTutor: Boolean(row.agreed_by_tutor),
    status: fromPgProposalStatus(row.status),
    createdAt: toIsoString(row.created_at),
  };
}

function rowToMessage(row: MessageRow): ChatMessageRecord {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    senderRole: row.sender_role,
    text: row.text,
    ...(row.proposal_id ? { proposalId: row.proposal_id } : {}),
    createdAt: toIsoString(row.created_at),
  };
}

function computeTermsHash(terms: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(terms)).digest("hex");
}

function validateProposalInput(input: CreateProposalInput): number {
  const start = typeof input.scheduledStart === "string" ? Date.parse(input.scheduledStart) : NaN;
  const end = typeof input.scheduledEnd === "string" ? Date.parse(input.scheduledEnd) : NaN;
  const minutes = (end - start) / 60000;
  if (!Number.isFinite(start) || !Number.isFinite(end) || minutes <= 0 || !Number.isInteger(minutes)) {
    throw new DomainError("VALIDATION_ERROR", "수업 시작·종료 시간을 올바른 분 단위로 입력해주세요.");
  }
  if (input.totalMinutes !== undefined && input.totalMinutes !== minutes) {
    throw new DomainError("VALIDATION_ERROR", "수업 시간이 시작·종료 시간과 일치하지 않습니다.");
  }
  if (!Number.isSafeInteger(input.agreedPriceAmount) || input.agreedPriceAmount < 0) {
    throw new DomainError("VALIDATION_ERROR", "금액은 0 이상의 정수여야 합니다.");
  }
  if (typeof input.location !== "string" || !input.location.trim()) {
    throw new DomainError("VALIDATION_ERROR", "수업 장소를 입력해주세요.");
  }
  return minutes;
}

/**
 * 협의(conversations · messages · proposals · chat_read_states) PostgreSQL 어댑터.
 * 동시 제안 수락 시 SELECT ... FOR UPDATE 및 DB 부분 유니크 인덱스(uq_proposals_one_accepted_per_conversation)로
 * 1건만 ACCEPTED(agreed) 되도록 보장한다.
 */
@Injectable()
export class PgNegotiationRepository
  implements NegotiationRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly conversations = new Map<string, ConversationRecord>();
  private readonly proposals = new Map<string, ProposalRecord>();
  private readonly messagesByConversation = new Map<string, ChatMessageRecord[]>();
  private readonly readStates = new Map<string, ChatReadStateRecord>();

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const [convRes, propRes, msgRes, readRes] = await Promise.all([
      this.pool.query<ConversationRow>(
        `SELECT id, course_id, course_title, learning_request_id, tutor_id, learner_id,
                current_proposal_id, current_version, booking_id, status, created_at, updated_at
           FROM conversations
          ORDER BY created_at ASC`,
      ),
      this.pool.query<ProposalRow>(
        `SELECT id, conversation_id, version, proposer_id, status, terms_json,
                agreed_by_learner, agreed_by_tutor, scheduled_start, scheduled_end,
                total_minutes, location, agreed_price_amount, learning_goal,
                unit_breakdown_json, created_at
           FROM proposals
          ORDER BY created_at ASC, version ASC`,
      ),
      this.pool.query<MessageRow>(
        `SELECT id, conversation_id, sender_id, sender_role, text, proposal_id, created_at
           FROM messages
          ORDER BY created_at ASC`,
      ),
      this.pool.query<ReadStateRow>(
        `SELECT conversation_id, user_id, last_read_at FROM chat_read_states`,
      ),
    ]);

    this.conversations.clear();
    this.messagesByConversation.clear();
    for (const row of convRes.rows) {
      const conv = rowToConversation(row);
      this.conversations.set(conv.id, conv);
      this.messagesByConversation.set(conv.id, []);
    }

    this.proposals.clear();
    for (const row of propRes.rows) {
      const prop = rowToProposal(row);
      this.proposals.set(prop.id, prop);
    }

    for (const row of msgRes.rows) {
      const msg = rowToMessage(row);
      const list = this.messagesByConversation.get(msg.conversationId) ?? [];
      list.push(msg);
      this.messagesByConversation.set(msg.conversationId, list);
    }

    this.readStates.clear();
    for (const row of readRes.rows) {
      const state: ChatReadStateRecord = {
        conversationId: row.conversation_id,
        userId: row.user_id,
        lastReadAt: toIsoString(row.last_read_at),
      };
      this.readStates.set(`${state.conversationId}:${state.userId}`, state);
    }
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.conversations.clear();
    this.proposals.clear();
    this.messagesByConversation.clear();
    this.readStates.clear();
  }

  async markAgreed(conversationId: string, bookingId?: string): Promise<void> {
    const updatedAt = new Date().toISOString();
    const conv = this.conversations.get(conversationId);
    if (conv) {
      conv.status = "agreed";
      if (bookingId) {
        conv.bookingId = bookingId;
      }
      conv.updatedAt = updatedAt;
    }

    if (this.pool.isEnabled()) {
      await this.pool.query(
        `UPDATE conversations
            SET status = 'agreed',
                booking_id = COALESCE($2, booking_id),
                updated_at = $3
          WHERE id = $1`,
        [toPgUuid(conversationId), bookingId ? toPgUuid(bookingId) : null, updatedAt],
      );
    }
  }

  async createConversation(
    courseId: string,
    tutorId: string,
    learnerId: string,
    learningRequestId?: string,
    courseTitle?: string,
  ): Promise<ConversationRecord> {
    if (tutorId === learnerId) {
      throw new DomainError(
        "SELF_DEALING_NOT_ALLOWED",
        "자기 자신의 개설 수업과는 협의하거나 거래할 수 없습니다.",
      );
    }

    if (this.pool.isEnabled()) {
      const pgCourseId = toPgUuid(courseId);
      const pgLearnerId = toPgUuid(learnerId);
      const existingRes = await this.pool.query<ConversationRow>(
        `SELECT id, course_id, course_title, learning_request_id, tutor_id, learner_id,
                current_proposal_id, current_version, booking_id, status, created_at, updated_at
           FROM conversations
          WHERE course_id = $1 AND learner_id = $2 AND status <> 'closed'
          LIMIT 1`,
        [pgCourseId, pgLearnerId],
      );
      if (existingRes.rows[0]) {
        const existing = rowToConversation(existingRes.rows[0]);
        if (courseTitle && !existing.courseTitle) {
          existing.courseTitle = courseTitle;
        }
        this.conversations.set(existing.id, existing);
        return existing;
      }

      const id = randomUUID();
      const now = new Date().toISOString();
      const conv: ConversationRecord = {
        id,
        courseId,
        courseTitle,
        learningRequestId,
        tutorId,
        learnerId,
        currentVersion: 0,
        status: "active",
        createdAt: now,
        updatedAt: now,
      };
      const welcomeMsg: ChatMessageRecord = {
        id: randomUUID(),
        conversationId: id,
        senderId: "system",
        senderRole: "system",
        text: "협의방이 생성되었습니다. 수업 일정, 장소, 학습 범위 등을 협의하고 최종 제안서에 합의해주세요.",
        createdAt: now,
      };

      await this.pool.withTransaction(async () => {
        await this.persistConversation(conv);
        await this.persistMessage(welcomeMsg);
      });

      this.conversations.set(id, conv);
      this.messagesByConversation.set(id, [welcomeMsg]);
      return conv;
    }

    for (const conv of this.conversations.values()) {
      if (conv.courseId === courseId && conv.learnerId === learnerId && conv.status !== "closed") {
        if (courseTitle && !conv.courseTitle) {
          conv.courseTitle = courseTitle;
        }
        return conv;
      }
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const conv: ConversationRecord = {
      id,
      courseId,
      courseTitle,
      learningRequestId,
      tutorId,
      learnerId,
      currentVersion: 0,
      status: "active",
      createdAt: now,
      updatedAt: now,
    };

    this.conversations.set(id, conv);
    this.messagesByConversation.set(id, []);
    await this.addMessage(
      id,
      "system",
      "system",
      "협의방이 생성되었습니다. 수업 일정, 장소, 학습 범위 등을 협의하고 최종 제안서에 합의해주세요.",
    );
    return conv;
  }

  async getConversation(id: string): Promise<ConversationRecord | undefined> {
    if (!this.pool.isEnabled()) {
      return this.conversations.get(id);
    }
    const { rows } = await this.pool.query<ConversationRow>(
      `SELECT id, course_id, course_title, learning_request_id, tutor_id, learner_id,
              current_proposal_id, current_version, booking_id, status, created_at, updated_at
         FROM conversations
        WHERE id = $1
        LIMIT 1`,
      [toPgUuid(id)],
    );
    const row = rows[0];
    if (!row) return undefined;
    const conv = rowToConversation(row);
    this.conversations.set(conv.id, conv);
    return conv;
  }

  async listConversationsByUser(userId: string): Promise<ConversationRecord[]> {
    if (!this.pool.isEnabled()) {
      return [...this.conversations.values()].filter(
        (c) => c.learnerId === userId || c.tutorId === userId,
      );
    }
    const { rows } = await this.pool.query<ConversationRow>(
      `SELECT id, course_id, course_title, learning_request_id, tutor_id, learner_id,
              current_proposal_id, current_version, booking_id, status, created_at, updated_at
         FROM conversations
        WHERE learner_id = $1 OR tutor_id = $1
        ORDER BY created_at ASC`,
      [toPgUuid(userId)],
    );
    const items = rows.map(rowToConversation);
    for (const conv of items) {
      this.conversations.set(conv.id, conv);
    }
    return items;
  }

  async addMessage(
    conversationId: string,
    senderId: string,
    senderRole: "learner" | "tutor" | "system",
    text: string,
    proposalId?: string,
  ): Promise<ChatMessageRecord> {
    if (typeof text !== "string" || !text.trim() || text.length > 5000) {
      throw new DomainError("VALIDATION_ERROR", "메시지는 1~5000자로 입력해주세요.");
    }
    const now = new Date().toISOString();
    const msg: ChatMessageRecord = {
      id: randomUUID(),
      conversationId,
      senderId,
      senderRole,
      text,
      proposalId,
      createdAt: now,
    };

    if (this.pool.isEnabled()) {
      await this.persistMessage(msg);
    }

    const list = this.messagesByConversation.get(conversationId) ?? [];
    list.push(msg);
    this.messagesByConversation.set(conversationId, list);

    const conv = this.conversations.get(conversationId);
    if (conv) {
      conv.updatedAt = now;
    }

    return msg;
  }

  async getMessages(conversationId: string): Promise<ChatMessageRecord[]> {
    if (!this.pool.isEnabled()) {
      return this.messagesByConversation.get(conversationId) ?? [];
    }
    const { rows } = await this.pool.query<MessageRow>(
      `SELECT id, conversation_id, sender_id, sender_role, text, proposal_id, created_at
         FROM messages
        WHERE conversation_id = $1
        ORDER BY created_at ASC`,
      [toPgUuid(conversationId)],
    );
    const items = rows.map(rowToMessage);
    this.messagesByConversation.set(conversationId, items);
    return items;
  }

  async createProposal(
    conversationId: string,
    proposedBy: string,
    isTutor: boolean,
    input: CreateProposalInput,
  ): Promise<ProposalRecord> {
    if (this.pool.isEnabled()) {
      return this.createProposalPg(conversationId, proposedBy, isTutor, input);
    }

    const conv = this.conversations.get(conversationId);
    if (!conv) {
      throw new DomainError("NOT_FOUND", "해당 협의방을 찾을 수 없습니다.");
    }
    if ((isTutor ? conv.tutorId : conv.learnerId) !== proposedBy) {
      throw new DomainError("FORBIDDEN", "협의 당사자만 제안할 수 있습니다.");
    }
    if (conv.status !== "active") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "종료되거나 이미 예약된 협의방에서는 제안서를 발행할 수 없습니다.",
      );
    }

    const minutes = validateProposalInput(input);

    for (const p of this.proposals.values()) {
      if (p.conversationId === conversationId && p.status === "proposed") {
        p.status = "superseded";
      }
    }

    const version = conv.currentVersion + 1;
    conv.currentVersion = version;

    const proposalId = randomUUID();
    const now = new Date().toISOString();
    const proposal: ProposalRecord = {
      id: proposalId,
      conversationId,
      version,
      proposedBy,
      scheduledStart: input.scheduledStart,
      scheduledEnd: input.scheduledEnd,
      totalMinutes: minutes,
      location: input.location,
      agreedPriceAmount: input.agreedPriceAmount,
      learningGoal: input.learningGoal ?? "협의된 학습 목표",
      unitBreakdown: input.unitBreakdown ?? [],
      agreedByLearner: !isTutor,
      agreedByTutor: isTutor,
      status: "proposed",
      createdAt: now,
    };

    this.proposals.set(proposalId, proposal);
    conv.currentProposalId = proposalId;
    conv.updatedAt = now;

    await this.addMessage(
      conversationId,
      proposedBy,
      isTutor ? "tutor" : "learner",
      `제안서(버전 ${version})가 발행되었습니다: ₩${input.agreedPriceAmount.toLocaleString()}원 / ${input.location}`,
      proposalId,
    );

    return proposal;
  }

  async getProposal(proposalId: string): Promise<ProposalRecord | undefined> {
    if (!this.pool.isEnabled()) {
      return this.proposals.get(proposalId);
    }
    const { rows } = await this.pool.query<ProposalRow>(
      `SELECT id, conversation_id, version, proposer_id, status, terms_json,
              agreed_by_learner, agreed_by_tutor, scheduled_start, scheduled_end,
              total_minutes, location, agreed_price_amount, learning_goal,
              unit_breakdown_json, created_at
         FROM proposals
        WHERE id = $1
        LIMIT 1`,
      [toPgUuid(proposalId)],
    );
    const row = rows[0];
    if (!row) return undefined;
    const prop = rowToProposal(row);
    this.proposals.set(prop.id, prop);
    return prop;
  }

  async agreeProposal(
    proposalId: string,
    userId: string,
    isTutor: boolean,
  ): Promise<ProposalRecord> {
    if (this.pool.isEnabled()) {
      return this.agreeProposalPg(proposalId, userId, isTutor);
    }

    const proposal = this.proposals.get(proposalId);
    if (!proposal) {
      throw new DomainError("NOT_FOUND", "해당 제안서를 찾을 수 없습니다.");
    }

    const conv = this.conversations.get(proposal.conversationId);
    if (!conv) {
      throw new DomainError("NOT_FOUND", "협의방을 찾을 수 없습니다.");
    }
    if ((isTutor ? conv.tutorId : conv.learnerId) !== userId) {
      throw new DomainError("FORBIDDEN", "협의 당사자만 동의할 수 있습니다.");
    }

    if (conv.currentProposalId !== proposalId || proposal.status === "superseded") {
      throw new DomainError(
        "STALE_PROPOSAL",
        "이전 버전의 제안서에는 동의할 수 없습니다. 최신 제안서를 확인하세요.",
      );
    }

    if (isTutor) {
      proposal.agreedByTutor = true;
    } else {
      proposal.agreedByLearner = true;
    }

    if (proposal.agreedByLearner && proposal.agreedByTutor) {
      proposal.status = "agreed";
    }

    if (proposal.status === "agreed") {
      await this.addMessage(
        conv.id,
        "system",
        "system",
        `🎉 양측이 제안서(버전 ${proposal.version})에 모두 동의하여 최종 합의되었습니다! 이제 예약을 확정할 수 있습니다.`,
        proposal.id,
      );
    } else {
      await this.addMessage(
        conv.id,
        userId,
        isTutor ? "tutor" : "learner",
        `제안서(버전 ${proposal.version})에 동의했습니다. 상대방의 동의를 기다립니다.`,
        proposal.id,
      );
    }

    return proposal;
  }

  async markRead(
    conversationId: string,
    userId: string,
    readAt: string = new Date().toISOString(),
  ): Promise<ChatReadStateRecord> {
    const key = `${conversationId}:${userId}`;
    const record: ChatReadStateRecord = {
      conversationId,
      userId,
      lastReadAt: readAt,
    };

    if (this.pool.isEnabled()) {
      await this.pool.query(
        `INSERT INTO chat_read_states (conversation_id, user_id, last_read_at, updated_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (conversation_id, user_id)
         DO UPDATE SET last_read_at = EXCLUDED.last_read_at, updated_at = now()`,
        [toPgUuid(conversationId), toPgUuid(userId), readAt],
      );
    }

    this.readStates.set(key, record);
    return record;
  }

  async getReadState(
    conversationId: string,
    userId: string,
  ): Promise<ChatReadStateRecord | undefined> {
    if (!this.pool.isEnabled()) {
      return this.readStates.get(`${conversationId}:${userId}`);
    }
    const { rows } = await this.pool.query<ReadStateRow>(
      `SELECT conversation_id, user_id, last_read_at
         FROM chat_read_states
        WHERE conversation_id = $1 AND user_id = $2
        LIMIT 1`,
      [toPgUuid(conversationId), toPgUuid(userId)],
    );
    const row = rows[0];
    if (!row) return undefined;
    const state: ChatReadStateRecord = {
      conversationId: row.conversation_id,
      userId: row.user_id,
      lastReadAt: toIsoString(row.last_read_at),
    };
    this.readStates.set(`${state.conversationId}:${state.userId}`, state);
    return state;
  }

  private async persistConversation(conv: ConversationRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO conversations (
         id, course_id, course_title, learning_request_id, tutor_id, learner_id,
         current_proposal_id, current_version, booking_id, status, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (id) DO NOTHING`,
      [
        toPgUuid(conv.id),
        toPgUuid(conv.courseId),
        conv.courseTitle ?? null,
        conv.learningRequestId && isUuid(conv.learningRequestId) ? conv.learningRequestId : null,
        toPgUuid(conv.tutorId),
        toPgUuid(conv.learnerId),
        conv.currentProposalId ? toPgUuid(conv.currentProposalId) : null,
        conv.currentVersion,
        conv.bookingId ? toPgUuid(conv.bookingId) : null,
        conv.status,
        conv.createdAt,
        conv.updatedAt,
      ],
    );
  }

  private async persistMessage(msg: ChatMessageRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO messages (id, conversation_id, sender_id, sender_role, text, proposal_id, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        toPgUuid(msg.id),
        toPgUuid(msg.conversationId),
        msg.senderId,
        msg.senderRole,
        msg.text,
        msg.proposalId ? toPgUuid(msg.proposalId) : null,
        msg.createdAt,
      ],
    );
    await this.pool.query(
      `UPDATE conversations SET updated_at = $2 WHERE id = $1`,
      [toPgUuid(msg.conversationId), msg.createdAt],
    );
  }

  /** 네이티브 async PG 협의방 생성 별칭 (기존 테스트 호환). */
  async createConversationAsync(
    courseId: string,
    tutorId: string,
    learnerId: string,
    learningRequestId?: string,
    courseTitle?: string,
  ): Promise<ConversationRecord> {
    return this.createConversation(courseId, tutorId, learnerId, learningRequestId, courseTitle);
  }

  /**
   * 네이티브 async PG 제안서 생성 (대화방 행 잠금 FOR UPDATE로 이전 ACTIVE 제안을 원자적 SUPERSEDED 전이).
   */
  private async createProposalPg(
    conversationId: string,
    proposedBy: string,
    isTutor: boolean,
    input: CreateProposalInput,
  ): Promise<ProposalRecord> {
    const minutes = validateProposalInput(input);
    const pgConvId = toPgUuid(conversationId);

    const result = await this.pool.withTransaction(async () => {
      const convRes = await this.pool.query<ConversationRow>(
        `SELECT id, course_id, course_title, learning_request_id, tutor_id, learner_id,
                current_proposal_id, current_version, booking_id, status, created_at, updated_at
           FROM conversations
          WHERE id = $1
          FOR UPDATE`,
        [pgConvId],
      );
      const convRow = convRes.rows[0];
      if (!convRow) {
        throw new DomainError("NOT_FOUND", "해당 협의방을 찾을 수 없습니다.");
      }
      const conv = rowToConversation(convRow);
      if ((isTutor ? conv.tutorId : conv.learnerId) !== proposedBy) {
        throw new DomainError("FORBIDDEN", "협의 당사자만 제안할 수 있습니다.");
      }
      if (conv.status !== "active") {
        throw new DomainError(
          "CONDITION_NOT_MET",
          "종료되거나 이미 예약된 협의방에서는 제안서를 발행할 수 없습니다.",
        );
      }

      const acceptedRes = await this.pool.query<{ id: string }>(
        `SELECT id FROM proposals WHERE conversation_id = $1 AND status = 'ACCEPTED'::proposal_status LIMIT 1`,
        [pgConvId],
      );
      if (acceptedRes.rows.length > 0) {
        throw new DomainError(
          "CONDITION_NOT_MET",
          "이미 최종 합의된 제안서가 있어 새 제안서를 발행할 수 없습니다.",
        );
      }

      await this.pool.query(
        `UPDATE proposals
            SET status = 'SUPERSEDED'::proposal_status
          WHERE conversation_id = $1 AND status = 'ACTIVE'::proposal_status`,
        [pgConvId],
      );

      const nextVersion = conv.currentVersion + 1;
      const proposalId = randomUUID();
      const now = new Date().toISOString();
      const proposal: ProposalRecord = {
        id: proposalId,
        conversationId: conv.id,
        version: nextVersion,
        proposedBy,
        scheduledStart: input.scheduledStart,
        scheduledEnd: input.scheduledEnd,
        totalMinutes: minutes,
        location: input.location,
        agreedPriceAmount: input.agreedPriceAmount,
        learningGoal: input.learningGoal ?? "협의된 학습 목표",
        unitBreakdown: input.unitBreakdown ?? [],
        agreedByLearner: !isTutor,
        agreedByTutor: isTutor,
        status: "proposed",
        createdAt: now,
      };

      const termsJson: Record<string, unknown> = {
        scheduledStart: proposal.scheduledStart,
        scheduledEnd: proposal.scheduledEnd,
        totalMinutes: proposal.totalMinutes,
        location: proposal.location,
        agreedPriceAmount: proposal.agreedPriceAmount,
        learningGoal: proposal.learningGoal,
        unitBreakdown: proposal.unitBreakdown,
      };
      const termsHash = computeTermsHash(termsJson);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      await this.pool.query(
        `INSERT INTO proposals (
           id, conversation_id, version, proposer_id, status, terms_hash, terms_json,
           expires_at, agreed_by_learner, agreed_by_tutor, scheduled_start, scheduled_end,
           total_minutes, location, agreed_price_amount, learning_goal, unit_breakdown_json,
           created_at
         ) VALUES (
           $1, $2, $3, $4, 'ACTIVE'::proposal_status, $5, $6::jsonb,
           $7, $8, $9, $10, $11,
           $12, $13, $14, $15, $16::jsonb,
           $17
         )`,
        [
          proposalId,
          pgConvId,
          nextVersion,
          toPgUuid(proposedBy),
          termsHash,
          JSON.stringify(termsJson),
          expiresAt,
          proposal.agreedByLearner,
          proposal.agreedByTutor,
          proposal.scheduledStart,
          proposal.scheduledEnd,
          proposal.totalMinutes,
          proposal.location,
          proposal.agreedPriceAmount,
          proposal.learningGoal,
          JSON.stringify(proposal.unitBreakdown),
          now,
        ],
      );

      await this.pool.query(
        `UPDATE conversations
            SET current_proposal_id = $2,
                current_version = $3,
                updated_at = $4
          WHERE id = $1`,
        [pgConvId, proposalId, nextVersion, now],
      );

      const msgId = randomUUID();
      await this.pool.query(
        `INSERT INTO messages (id, conversation_id, sender_id, sender_role, text, proposal_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          msgId,
          pgConvId,
          proposedBy,
          isTutor ? "tutor" : "learner",
          `제안서(버전 ${nextVersion})가 발행되었습니다: ₩${input.agreedPriceAmount.toLocaleString()}원 / ${input.location}`,
          proposalId,
          now,
        ],
      );

      conv.currentVersion = nextVersion;
      conv.currentProposalId = proposalId;
      conv.updatedAt = now;
      this.conversations.set(conv.id, conv);
      this.proposals.set(proposal.id, proposal);
      return proposal;
    });

    return result;
  }

  /**
   * 네이티브 async PG 제안서 수락 (동시성 제어).
   * conversations/proposals 행을 FOR UPDATE로 잠그고, 이미 ACCEPTED(agreed)된 제안의
   * 중복 수락은 409 CONDITION_NOT_MET로 거절해 동시 수락 시 정확히 1건만 AGREED가 된다.
   */
  private async agreeProposalPg(
    proposalId: string,
    userId: string,
    isTutor: boolean,
  ): Promise<ProposalRecord> {
    if (!isUuid(proposalId)) {
      throw new DomainError("NOT_FOUND", "해당 제안서를 찾을 수 없습니다.");
    }

    try {
      return await this.pool.withTransaction(async () => {
        const lookup = await this.pool.query<{ conversation_id: string }>(
          `SELECT conversation_id FROM proposals WHERE id = $1`,
          [proposalId],
        );
        const convId = lookup.rows[0]?.conversation_id;
        if (!convId) {
          throw new DomainError("NOT_FOUND", "해당 제안서를 찾을 수 없습니다.");
        }

        const convRes = await this.pool.query<ConversationRow>(
          `SELECT id, course_id, course_title, learning_request_id, tutor_id, learner_id,
                  current_proposal_id, current_version, booking_id, status, created_at, updated_at
             FROM conversations
            WHERE id = $1
            FOR UPDATE`,
          [convId],
        );
        const convRow = convRes.rows[0];
        if (!convRow) {
          throw new DomainError("NOT_FOUND", "협의방을 찾을 수 없습니다.");
        }
        const conv = rowToConversation(convRow);
        if ((isTutor ? conv.tutorId : conv.learnerId) !== userId) {
          throw new DomainError("FORBIDDEN", "협의 당사자만 동의할 수 있습니다.");
        }

        const propRes = await this.pool.query<ProposalRow>(
          `SELECT id, conversation_id, version, proposer_id, status, terms_json,
                  agreed_by_learner, agreed_by_tutor, scheduled_start, scheduled_end,
                  total_minutes, location, agreed_price_amount, learning_goal,
                  unit_breakdown_json, created_at
             FROM proposals
            WHERE id = $1
            FOR UPDATE`,
          [proposalId],
        );
        const propRow = propRes.rows[0];
        if (!propRow) {
          throw new DomainError("NOT_FOUND", "해당 제안서를 찾을 수 없습니다.");
        }

        if (conv.currentProposalId !== proposalId || propRow.status === "SUPERSEDED") {
          throw new DomainError(
            "STALE_PROPOSAL",
            "이전 버전의 제안서에는 동의할 수 없습니다. 최신 제안서를 확인하세요.",
          );
        }

        if (propRow.status === "ACCEPTED") {
          throw new DomainError("CONDITION_NOT_MET", "이미 최종 합의된 제안서입니다.");
        }

        const agreedByTutor = isTutor ? true : Boolean(propRow.agreed_by_tutor);
        const agreedByLearner = !isTutor ? true : Boolean(propRow.agreed_by_learner);
        const nextStatus: PgProposalStatus =
          agreedByLearner && agreedByTutor ? "ACCEPTED" : "ACTIVE";

        const updatedRes = await this.pool.query<ProposalRow>(
          `UPDATE proposals
              SET agreed_by_learner = $2,
                  agreed_by_tutor = $3,
                  status = $4::proposal_status
            WHERE id = $1
            RETURNING id, conversation_id, version, proposer_id, status, terms_json,
                      agreed_by_learner, agreed_by_tutor, scheduled_start, scheduled_end,
                      total_minutes, location, agreed_price_amount, learning_goal,
                      unit_breakdown_json, created_at`,
          [proposalId, agreedByLearner, agreedByTutor, nextStatus],
        );
        const updated = rowToProposal(updatedRes.rows[0]);

        const now = new Date().toISOString();
        const msgText =
          updated.status === "agreed"
            ? `🎉 양측이 제안서(버전 ${updated.version})에 모두 동의하여 최종 합의되었습니다! 이제 예약을 확정할 수 있습니다.`
            : `제안서(버전 ${updated.version})에 동의했습니다. 상대방의 동의를 기다립니다.`;

        await this.pool.query(
          `INSERT INTO messages (id, conversation_id, sender_id, sender_role, text, proposal_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            randomUUID(),
            convId,
            updated.status === "agreed" ? "system" : userId,
            updated.status === "agreed" ? "system" : isTutor ? "tutor" : "learner",
            msgText,
            updated.id,
            now,
          ],
        );

        await this.pool.query(
          `UPDATE conversations SET updated_at = $2 WHERE id = $1`,
          [convId, now],
        );

        this.proposals.set(updated.id, updated);
        this.conversations.set(conv.id, { ...conv, updatedAt: now });
        return updated;
      });
    } catch (error) {
      if (isPgErrorCode(error, "23505")) {
        throw new DomainError("CONDITION_NOT_MET", "이미 최종 합의된 제안서가 존재합니다.");
      }
      throw error;
    }
  }

  async createProposalAsync(
    conversationId: string,
    proposedBy: string,
    isTutor: boolean,
    input: CreateProposalInput,
  ): Promise<ProposalRecord> {
    return this.createProposal(conversationId, proposedBy, isTutor, input);
  }

  async agreeProposalAsync(
    proposalId: string,
    userId: string,
    isTutor: boolean,
  ): Promise<ProposalRecord> {
    return this.agreeProposal(proposalId, userId, isTutor);
  }

  async getProposalAsync(proposalId: string): Promise<ProposalRecord | undefined> {
    return this.getProposal(proposalId);
  }

  async getMessagesAsync(conversationId: string): Promise<ChatMessageRecord[]> {
    return this.getMessages(conversationId);
  }
}
