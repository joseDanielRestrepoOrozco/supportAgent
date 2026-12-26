import { Pool, type QueryResultRow } from 'pg';
import type { TicketType } from '../classification/ticket-router.js';
import type { ApprovalKind, ApprovalRecord, ApprovalStatus } from '../approvals/approval.js';
import type { EscalationRecord, EscalationReviewOutcome } from '../escalations/escalation.js';
import type { MetricsSummary } from '../metrics/metrics.js';
import { actionProposalSchema, type ActionProposal } from '../shared/agents.js';
import type { Customer, ServiceLog, SimilarTicket } from '../shared/support-data.js';
import type { ResolveApprovalInput, SaveTriageInput, SupportStore } from './support-store.js';

interface CustomerRow extends QueryResultRow {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly plan: string;
  readonly metadata: Record<string, unknown>;
  readonly created_at: Date | string;
}

interface ServiceLogRow extends QueryResultRow {
  readonly id: number;
  readonly customer_id: string;
  readonly service: string;
  readonly level: string;
  readonly message: string;
  readonly logged_at: Date | string;
}

interface SimilarTicketRow extends QueryResultRow {
  readonly id: string;
  readonly customer_id: string | null;
  readonly subject: string;
  readonly body: string;
  readonly resolution: string;
  readonly resolved_at: Date | string;
}

interface ApprovalRow extends QueryResultRow {
  readonly id: string;
  readonly ticket_id: string;
  readonly kind: ApprovalKind;
  readonly status: ApprovalStatus;
  readonly proposed_text: string | null;
  readonly action_payload: unknown;
  readonly final_text: string | null;
  readonly edit_distance: number | null;
  readonly reviewer: string | null;
  readonly execution_result: unknown;
  readonly created_at: Date | string;
  readonly decided_at: Date | string | null;
  readonly executed_at: Date | string | null;
}

interface EscalationRow extends QueryResultRow {
  readonly id: string;
  readonly ticket_id: string;
  readonly summary: string;
  readonly reason: string;
  readonly review_outcome: EscalationReviewOutcome | null;
  readonly created_at: Date | string;
  readonly reviewed_at: Date | string | null;
}

interface TicketCountRow extends QueryResultRow {
  readonly route_type: TicketType;
  readonly count: number;
}

interface DraftMetricsRow extends QueryResultRow {
  readonly total: number;
  readonly pending: number;
  readonly accepted_unchanged: number;
  readonly edited: number;
  readonly rejected: number;
  readonly average_edit_distance: number;
}

interface ActionMetricsRow extends QueryResultRow {
  readonly total: number;
  readonly pending: number;
  readonly approved: number;
  readonly rejected: number;
}

interface EscalationMetricsRow extends QueryResultRow {
  readonly total: number;
  readonly correct: number;
  readonly incorrect: number;
  readonly unreviewed: number;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableIso(value: Date | string | null): string | null {
  return value === null ? null : toIso(value);
}

function mapApproval(row: ApprovalRow): ApprovalRecord {
  const actionPayload: ActionProposal | null =
    row.action_payload === null ? null : actionProposalSchema.parse(row.action_payload);
  return {
    id: row.id,
    ticketId: row.ticket_id,
    kind: row.kind,
    status: row.status,
    proposedText: row.proposed_text,
    actionPayload,
    finalText: row.final_text,
    editDistance: row.edit_distance,
    reviewer: row.reviewer,
    executionResult: row.execution_result,
    createdAt: toIso(row.created_at),
    decidedAt: toNullableIso(row.decided_at),
    executedAt: toNullableIso(row.executed_at),
  };
}

function mapEscalation(row: EscalationRow): EscalationRecord {
  return {
    id: row.id,
    ticketId: row.ticket_id,
    summary: row.summary,
    reason: row.reason,
    reviewOutcome: row.review_outcome,
    createdAt: toIso(row.created_at),
    reviewedAt: toNullableIso(row.reviewed_at),
  };
}

export default class PostgresSupportStore implements SupportStore {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async saveTriage(input: SaveTriageInput): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { ticket } = input;
      await client.query(
        `INSERT INTO tickets
          (id, customer_id, message, route_type, confidence, probabilities, needs_review, status)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
        [
          ticket.id,
          ticket.customerId,
          ticket.message,
          ticket.routeType,
          ticket.confidence,
          JSON.stringify(ticket.probabilities),
          ticket.needsReview,
          ticket.status,
        ],
      );

      if (input.approval) {
        const { approval } = input;
        await client.query(
          `INSERT INTO approvals (id, ticket_id, kind, proposed_text, action_payload)
           VALUES ($1, $2, $3, $4, $5::jsonb)`,
          [
            approval.id,
            approval.ticketId,
            approval.kind,
            approval.proposedText,
            approval.actionPayload === null ? null : JSON.stringify(approval.actionPayload),
          ],
        );
      }

      if (input.escalation) {
        const { escalation } = input;
        await client.query(
          `INSERT INTO escalations (id, ticket_id, summary, reason)
           VALUES ($1, $2, $3, $4)`,
          [escalation.id, escalation.ticketId, escalation.summary, escalation.reason],
        );
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getApproval(id: string): Promise<ApprovalRecord | null> {
    const result = await this.pool.query<ApprovalRow>('SELECT * FROM approvals WHERE id = $1', [
      id,
    ]);
    const [row] = result.rows;
    return row === undefined ? null : mapApproval(row);
  }

  async listApprovals(status?: ApprovalStatus): Promise<ApprovalRecord[]> {
    const result =
      status === undefined
        ? await this.pool.query<ApprovalRow>('SELECT * FROM approvals ORDER BY created_at DESC')
        : await this.pool.query<ApprovalRow>(
            'SELECT * FROM approvals WHERE status = $1 ORDER BY created_at DESC',
            [status],
          );
    return result.rows.map(mapApproval);
  }

  async resolveApproval(input: ResolveApprovalInput): Promise<ApprovalRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query<ApprovalRow>(
        `UPDATE approvals
         SET status = $2, final_text = $3, reviewer = $4, edit_distance = $5, decided_at = now()
         WHERE id = $1 AND status = 'pending'
         RETURNING *`,
        [input.id, input.decision, input.finalText, input.reviewer, input.editDistance],
      );
      const [row] = updated.rows;
      if (row === undefined) {
        await client.query('ROLLBACK');
        return null;
      }

      await client.query(`UPDATE tickets SET status = $2, updated_at = now() WHERE id = $1`, [
        row.ticket_id,
        input.ticketStatus,
      ]);
      await client.query('COMMIT');
      return mapApproval(row);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async markApprovalExecuted(id: string, result: unknown): Promise<ApprovalRecord | null> {
    const updated = await this.pool.query<ApprovalRow>(
      `UPDATE approvals
       SET execution_result = $2::jsonb, executed_at = now()
       WHERE id = $1
       RETURNING *`,
      [id, JSON.stringify(result ?? null)],
    );
    const [row] = updated.rows;
    return row === undefined ? null : mapApproval(row);
  }

  async reviewEscalation(
    id: string,
    outcome: EscalationReviewOutcome,
  ): Promise<EscalationRecord | null> {
    const updated = await this.pool.query<EscalationRow>(
      `UPDATE escalations
       SET review_outcome = $2, reviewed_at = now()
       WHERE id = $1
       RETURNING *`,
      [id, outcome],
    );
    const [row] = updated.rows;
    return row === undefined ? null : mapEscalation(row);
  }

  async getMetrics(): Promise<MetricsSummary> {
    const [ticketRows, draftRows, actionRows, escalationRows] = await Promise.all([
      this.pool.query<TicketCountRow>(
        'SELECT route_type, count(*)::int AS count FROM tickets GROUP BY route_type',
      ),
      this.pool.query<DraftMetricsRow>(
        `SELECT
           count(*) FILTER (WHERE kind IN ('reply', 'diagnostic_draft'))::int AS total,
           count(*) FILTER (WHERE kind IN ('reply', 'diagnostic_draft') AND status = 'pending')::int AS pending,
           count(*) FILTER (
             WHERE kind IN ('reply', 'diagnostic_draft')
               AND status = 'approved'
               AND coalesce(edit_distance, 0) = 0
           )::int AS accepted_unchanged,
           count(*) FILTER (
             WHERE kind IN ('reply', 'diagnostic_draft')
               AND status = 'approved'
               AND edit_distance > 0
           )::int AS edited,
           count(*) FILTER (
             WHERE kind IN ('reply', 'diagnostic_draft') AND status = 'rejected'
           )::int AS rejected,
           coalesce(
             avg(edit_distance) FILTER (
               WHERE kind IN ('reply', 'diagnostic_draft')
                 AND status = 'approved'
                 AND edit_distance > 0
             ),
             0
           )::float AS average_edit_distance
         FROM approvals`,
      ),
      this.pool.query<ActionMetricsRow>(
        `SELECT
           count(*) FILTER (WHERE kind = 'action')::int AS total,
           count(*) FILTER (WHERE kind = 'action' AND status = 'pending')::int AS pending,
           count(*) FILTER (WHERE kind = 'action' AND status = 'approved')::int AS approved,
           count(*) FILTER (WHERE kind = 'action' AND status = 'rejected')::int AS rejected
         FROM approvals`,
      ),
      this.pool.query<EscalationMetricsRow>(
        `SELECT
           count(*)::int AS total,
           count(*) FILTER (WHERE review_outcome = 'correct')::int AS correct,
           count(*) FILTER (WHERE review_outcome = 'incorrect')::int AS incorrect,
           count(*) FILTER (WHERE review_outcome IS NULL)::int AS unreviewed
         FROM escalations`,
      ),
    ]);

    const ticketsByRoute: Record<TicketType, number> = {
      faq: 0,
      technical: 0,
      complaint: 0,
      action: 0,
    };
    let totalTickets = 0;
    for (const row of ticketRows.rows) {
      const count = Number(row.count);
      ticketsByRoute[row.route_type] = count;
      totalTickets += count;
    }

    const [draft] = draftRows.rows;
    const draftTotals = {
      total: Number(draft?.total ?? 0),
      pending: Number(draft?.pending ?? 0),
      acceptedUnchanged: Number(draft?.accepted_unchanged ?? 0),
      edited: Number(draft?.edited ?? 0),
      rejected: Number(draft?.rejected ?? 0),
      averageEditDistance: Number(draft?.average_edit_distance ?? 0),
    };
    const draftsReviewed =
      draftTotals.acceptedUnchanged + draftTotals.edited + draftTotals.rejected;
    const acceptedDrafts = draftTotals.acceptedUnchanged + draftTotals.edited;

    const [action] = actionRows.rows;
    const [escalation] = escalationRows.rows;

    return {
      totalTickets,
      ticketsByRoute,
      drafts: {
        ...draftTotals,
        acceptanceRate: draftsReviewed === 0 ? 0 : acceptedDrafts / draftsReviewed,
        correctionRate: draftsReviewed === 0 ? 0 : draftTotals.edited / draftsReviewed,
        rejectionRate: draftsReviewed === 0 ? 0 : draftTotals.rejected / draftsReviewed,
      },
      actions: {
        total: Number(action?.total ?? 0),
        pending: Number(action?.pending ?? 0),
        approved: Number(action?.approved ?? 0),
        rejected: Number(action?.rejected ?? 0),
      },
      escalations: {
        total: Number(escalation?.total ?? 0),
        correct: Number(escalation?.correct ?? 0),
        incorrect: Number(escalation?.incorrect ?? 0),
        unreviewed: Number(escalation?.unreviewed ?? 0),
      },
    };
  }

  async getCustomer(id: string): Promise<Customer | null> {
    const result = await this.pool.query<CustomerRow>(
      'SELECT id, name, email, plan, metadata, created_at FROM customers WHERE id = $1',
      [id],
    );
    const [row] = result.rows;
    if (row === undefined) {
      return null;
    }
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      plan: row.plan,
      metadata: row.metadata,
      createdAt: toIso(row.created_at),
    };
  }

  async getServiceLogs(customerId: string, since: Date): Promise<ServiceLog[]> {
    const result = await this.pool.query<ServiceLogRow>(
      `SELECT id::int AS id, customer_id, service, level, message, logged_at
       FROM service_logs
       WHERE customer_id = $1 AND logged_at >= $2
       ORDER BY logged_at DESC
       LIMIT 50`,
      [customerId, since],
    );
    return result.rows.map((row) => ({
      id: row.id,
      customerId: row.customer_id,
      service: row.service,
      level: row.level,
      message: row.message,
      loggedAt: toIso(row.logged_at),
    }));
  }

  async searchSimilarTickets(query: string, limit: number): Promise<SimilarTicket[]> {
    const result = await this.pool.query<SimilarTicketRow>(
      `SELECT id, customer_id, subject, body, resolution, resolved_at
       FROM resolved_tickets
       WHERE to_tsvector('simple', subject || ' ' || body) @@ plainto_tsquery('simple', $1)
       ORDER BY resolved_at DESC
       LIMIT $2`,
      [query, limit],
    );
    return result.rows.map((row) => ({
      id: row.id,
      customerId: row.customer_id,
      subject: row.subject,
      body: row.body,
      resolution: row.resolution,
      resolvedAt: toIso(row.resolved_at),
    }));
  }
}
