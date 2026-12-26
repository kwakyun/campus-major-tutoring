import {
  ChatMessageRecord,
  ChatReadStateRecord,
  ConversationRecord,
  CreateProposalInput,
  ProposalRecord,
} from "./negotiation.types";

export const NEGOTIATION_REPOSITORY = Symbol("NEGOTIATION_REPOSITORY");

/**
 * 협의(Conversation, Proposal, Message, ReadState) 저장소 포트.
 * 인메모리 구현체와 PostgreSQL 구현체를 DI 토큰으로 교체 가능하게 분리한다.
 */
export interface NegotiationRepositoryPort {
  markAgreed(conversationId: string, bookingId?: string): Promise<void>;
  createConversation(
    courseId: string,
    tutorId: string,
    learnerId: string,
    learningRequestId?: string,
    courseTitle?: string,
  ): Promise<ConversationRecord>;
  getConversation(id: string): Promise<ConversationRecord | undefined>;
  listConversationsByUser(userId: string): Promise<ConversationRecord[]>;
  addMessage(
    conversationId: string,
    senderId: string,
    senderRole: "learner" | "tutor" | "system",
    text: string,
    proposalId?: string,
  ): Promise<ChatMessageRecord>;
  getMessages(conversationId: string): Promise<ChatMessageRecord[]>;
  createProposal(
    conversationId: string,
    proposedBy: string,
    isTutor: boolean,
    input: CreateProposalInput,
  ): Promise<ProposalRecord>;
  getProposal(proposalId: string): Promise<ProposalRecord | undefined>;
  agreeProposal(proposalId: string, userId: string, isTutor: boolean): Promise<ProposalRecord>;
  markRead(conversationId: string, userId: string, readAt?: string): Promise<ChatReadStateRecord>;
  getReadState(conversationId: string, userId: string): Promise<ChatReadStateRecord | undefined>;
}
