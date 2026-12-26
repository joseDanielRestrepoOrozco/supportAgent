import type { TicketType } from '../classification/ticket-router.js';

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
