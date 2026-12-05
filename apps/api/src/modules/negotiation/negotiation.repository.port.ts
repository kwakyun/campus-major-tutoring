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
  markAgreed(conversationId: string, bookingId?: string): void;
  createConversation(
    courseId: string,
    tutorId: string,
    learnerId: string,
    learningRequestId?: string,
    courseTitle?: string,
  ): ConversationRecord;
  getConversation(id: string): ConversationRecord | undefined;
  listConversationsByUser(userId: string): ConversationRecord[];
  addMessage(
    conversationId: string,
    senderId: string,
    senderRole: "learner" | "tutor" | "system",
    text: string,
    proposalId?: string,
  ): ChatMessageRecord;
  getMessages(conversationId: string): ChatMessageRecord[];
  createProposal(
    conversationId: string,
    proposedBy: string,
    isTutor: boolean,
    input: CreateProposalInput,
  ): ProposalRecord;
  getProposal(proposalId: string): ProposalRecord | undefined;
  agreeProposal(proposalId: string, userId: string, isTutor: boolean): ProposalRecord;
  markRead(conversationId: string, userId: string, readAt?: string): ChatReadStateRecord;
  getReadState(conversationId: string, userId: string): ChatReadStateRecord | undefined;
}
