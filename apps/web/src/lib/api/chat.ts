import { apiEndpoint } from "../generated/api-operations";
import { request } from "./http";

export type ProposalStatus = "proposed" | "agreed" | "rejected" | "superseded";

export interface UnitBreakdownItem {
  title: string;
  description?: string;
}

export interface ProposalRecord {
  id: string;
  conversationId: string;
  version: number;
  proposedBy: string;
  scheduledStart: string;
  scheduledEnd: string;
  totalMinutes: number;
  location: string;
  agreedPriceAmount: number;
  learningGoal: string;
  unitBreakdown: UnitBreakdownItem[];
  agreedByLearner: boolean;
  agreedByTutor: boolean;
  status: ProposalStatus;
  createdAt: string;
}

export interface ChatMessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: "learner" | "tutor" | "system";
  text: string;
  proposalId?: string;
  createdAt: string;
}

export interface ConversationRecord {
  id: string;
  courseId: string;
  courseTitle?: string;
  learningRequestId?: string;
  tutorId: string;
  learnerId: string;
  currentProposalId?: string;
  currentVersion: number;
  bookingId?: string;
  status: "active" | "agreed" | "closed";
  createdAt: string;
  updatedAt: string;
}

export interface ConversationProposalSummary {
  id: string;
  version: number;
  agreedPriceAmount: number;
  totalMinutes: number;
  scheduledStart: string;
  status: ProposalStatus;
  agreedByLearner: boolean;
  agreedByTutor: boolean;
}

export interface ConversationSummary extends ConversationRecord {
  courseTitle: string;
  counterpartId: string;
  counterpartName: string;
  counterpartRole: "learner" | "tutor";
  lastMessageText: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  currentProposalSummary: ConversationProposalSummary | null;
}

export interface CreateProposalInput {
  scheduledStart: string;
  scheduledEnd: string;
  totalMinutes?: number;
  location: string;
  agreedPriceAmount: number;
  learningGoal?: string;
  unitBreakdown?: UnitBreakdownItem[];
}

export async function listConversations(): Promise<ConversationSummary[]> {
  return request<ConversationSummary[]>(apiEndpoint("GET /conversations"));
}

export async function createConversation(
  courseId: string,
  learningRequestId?: string,
): Promise<ConversationRecord> {
  return request<ConversationRecord>(apiEndpoint("POST /conversations"), {
    body: JSON.stringify({ courseId, learningRequestId }),
  });
}

export async function getConversation(
  id: string,
): Promise<{ conversation: ConversationRecord; currentProposal: ProposalRecord | null }> {
  return request<{ conversation: ConversationRecord; currentProposal: ProposalRecord | null }>(
    apiEndpoint("GET /conversations/{id}", { id }),
  );
}

export async function listMessages(conversationId: string): Promise<ChatMessageRecord[]> {
  return request<ChatMessageRecord[]>(apiEndpoint("GET /conversations/{id}/messages", { id: conversationId }));
}

export async function sendMessage(conversationId: string, text: string): Promise<ChatMessageRecord> {
  return request<ChatMessageRecord>(apiEndpoint("POST /conversations/{id}/messages", { id: conversationId }), {
    body: JSON.stringify({ text }),
  });
}

export async function markConversationRead(
  conversationId: string,
): Promise<{ conversationId: string; userId: string; lastReadAt: string }> {
  return request<{ conversationId: string; userId: string; lastReadAt: string }>(
    apiEndpoint("POST /conversations/{id}/read", { id: conversationId }),
    {
      body: JSON.stringify({}),
    },
  );
}

export async function createProposal(
  conversationId: string,
  input: CreateProposalInput,
): Promise<ProposalRecord> {
  return request<ProposalRecord>(apiEndpoint("POST /conversations/{id}/proposals", { id: conversationId }), {
    body: JSON.stringify(input),
  });
}

export async function agreeProposal(
  conversationId: string,
  proposalId: string,
): Promise<ProposalRecord> {
  return request<ProposalRecord>(
    apiEndpoint("POST /conversations/{id}/proposals/{proposalId}/agree", {
      id: conversationId,
      proposalId,
    }),
    {
      body: JSON.stringify({}),
    },
  );
}

export async function createBookingFromProposal(
  conversationId: string,
  proposalId: string,
): Promise<{ booking: { id: string; status: string } }> {
  return request<{ booking: { id: string; status: string } }>(apiEndpoint("POST /bookings"), {
    body: JSON.stringify({ conversationId, proposalId }),
  });
}
