import { z } from 'zod';
import type { TicketType } from './ticket-router.js';

export const APPROVAL_KINDS = ['reply', 'diagnostic_draft', 'action'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const TICKET_STATUSES = [
  'draft_pending_approval',
  'diagnostic_draft',
  'escalated',
  'action_pending_approval',
  'reply_sent',
  'action_executed',
  'handed_to_human',
  'rejected',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const ESCALATION_REVIEW_OUTCOMES = ['correct', 'incorrect'] as const;
export type EscalationReviewOutcome = (typeof ESCALATION_REVIEW_OUTCOMES)[number];

export const actionProposalSchema = z.object({
  actionType: z.enum(['refund', 'plan_change', 'cancellation']),
  parameters: z.record(z.string(), z.unknown()),
  rationale: z.string().min(1),
});
export type ActionProposal = z.infer<typeof actionProposalSchema>;

export interface ActionProposalInput {
  readonly customerId: string;
  readonly message: string;
}

export interface TextAgent {
  answer(prompt: string): Promise<string>;
}

export interface ActionAgent {
  propose(input: ActionProposalInput): Promise<ActionProposal>;
}

export interface Customer {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly plan: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

export interface ServiceLog {
  readonly id: number;
  readonly customerId: string;
  readonly service: string;
  readonly level: string;
  readonly message: string;
  readonly loggedAt: string;
}

export interface SimilarTicket {
  readonly id: string;
  readonly customerId: string | null;
  readonly subject: string;
  readonly body: string;
  readonly resolution: string;
  readonly resolvedAt: string;
}

export interface TicketRecord {
  readonly id: string;
  readonly customerId: string;
  readonly message: string;
  readonly routeType: TicketType;
  readonly confidence: number;
  readonly probabilities: Readonly<Record<TicketType, number>>;
  readonly needsReview: boolean;
  readonly status: TicketStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface NewTicket {
  readonly id: string;
  readonly customerId: string;
  readonly message: string;
  readonly routeType: TicketType;
  readonly confidence: number;
  readonly probabilities: Readonly<Record<TicketType, number>>;
  readonly needsReview: boolean;
  readonly status: TicketStatus;
}

export interface ApprovalRecord {
  readonly id: string;
  readonly ticketId: string;
  readonly kind: ApprovalKind;
  readonly status: ApprovalStatus;
  readonly proposedText: string | null;
  readonly actionPayload: ActionProposal | null;
  readonly finalText: string | null;
  readonly editDistance: number | null;
  readonly reviewer: string | null;
  readonly executionResult: unknown;
  readonly createdAt: string;
  readonly decidedAt: string | null;
  readonly executedAt: string | null;
}

export interface NewApproval {
  readonly id: string;
  readonly ticketId: string;
  readonly kind: ApprovalKind;
  readonly proposedText: string | null;
  readonly actionPayload: ActionProposal | null;
}

export interface EscalationRecord {
  readonly id: string;
  readonly ticketId: string;
  readonly summary: string;
  readonly reason: string;
  readonly reviewOutcome: EscalationReviewOutcome | null;
  readonly createdAt: string;
  readonly reviewedAt: string | null;
}

export interface NewEscalation {
  readonly id: string;
  readonly ticketId: string;
  readonly summary: string;
  readonly reason: string;
}

export interface DraftMetrics {
  readonly total: number;
  readonly pending: number;
  readonly acceptedUnchanged: number;
  readonly edited: number;
  readonly rejected: number;
  readonly averageEditDistance: number;
  readonly acceptanceRate: number;
  readonly correctionRate: number;
  readonly rejectionRate: number;
}

export interface ActionMetrics {
  readonly total: number;
  readonly pending: number;
  readonly approved: number;
  readonly rejected: number;
}

export interface EscalationMetrics {
  readonly total: number;
  readonly correct: number;
  readonly incorrect: number;
  readonly unreviewed: number;
}

export interface MetricsSummary {
  readonly totalTickets: number;
  readonly ticketsByRoute: Readonly<Record<TicketType, number>>;
  readonly drafts: DraftMetrics;
  readonly actions: ActionMetrics;
  readonly escalations: EscalationMetrics;
}
