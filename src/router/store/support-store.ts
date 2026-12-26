import type { ApprovalRecord, ApprovalStatus, NewApproval } from '../approvals/approval.js';
import type {
  EscalationRecord,
  EscalationReviewOutcome,
  NewEscalation,
} from '../escalations/escalation.js';
import type { MetricsSummary } from '../metrics/metrics.js';
import type { Customer, ServiceLog, SimilarTicket } from '../shared/support-data.js';
import type { NewTicket, TicketStatus } from '../triage/ticket.js';

export interface SaveTriageInput {
  readonly ticket: NewTicket;
  readonly approval?: NewApproval;
  readonly escalation?: NewEscalation;
}

export interface ResolveApprovalInput {
  readonly id: string;
  readonly decision: 'approved' | 'rejected';
  readonly finalText: string | null;
  readonly reviewer: string | null;
  readonly editDistance: number | null;
  readonly ticketStatus: TicketStatus;
}

export interface SupportStore {
  saveTriage(input: SaveTriageInput): Promise<void>;
  getApproval(id: string): Promise<ApprovalRecord | null>;
  listApprovals(status?: ApprovalStatus): Promise<ApprovalRecord[]>;
  resolveApproval(input: ResolveApprovalInput): Promise<ApprovalRecord | null>;
  markApprovalExecuted(id: string, result: unknown): Promise<ApprovalRecord | null>;
  reviewEscalation(id: string, outcome: EscalationReviewOutcome): Promise<EscalationRecord | null>;
  getMetrics(): Promise<MetricsSummary>;
  getCustomer(id: string): Promise<Customer | null>;
  getServiceLogs(customerId: string, since: Date): Promise<ServiceLog[]>;
  searchSimilarTickets(query: string, limit: number): Promise<SimilarTicket[]>;
}

export type SupportDataReader = Pick<
  SupportStore,
  'getCustomer' | 'getServiceLogs' | 'searchSimilarTickets'
>;

export type ApprovalStore = Pick<
  SupportStore,
  'getApproval' | 'listApprovals' | 'resolveApproval' | 'markApprovalExecuted'
>;
