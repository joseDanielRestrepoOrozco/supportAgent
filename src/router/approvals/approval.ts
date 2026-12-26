import type { ActionProposal } from '../shared/agents.js';

export const APPROVAL_KINDS = ['reply', 'diagnostic_draft', 'action'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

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
