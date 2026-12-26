import type { TicketType } from '../classification/ticket-router.js';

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
