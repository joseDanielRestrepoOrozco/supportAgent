export const ESCALATION_REVIEW_OUTCOMES = ['correct', 'incorrect'] as const;
export type EscalationReviewOutcome = (typeof ESCALATION_REVIEW_OUTCOMES)[number];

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
