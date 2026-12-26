import { describe, expect, it, vi } from 'vitest';
import { TriageTicketUseCase, type TriageAgents } from './ticket-triage.js';
import type { TicketRoute, TicketRouter } from '../classification/ticket-router.js';
import { ApprovalService } from '../approvals/approval-service.js';
import editDistance from '../approvals/edit-distance.js';
import type { ApprovalRecord } from '../approvals/approval.js';
import EscalationService from '../escalations/escalation-service.js';
import type { EscalationRecord } from '../escalations/escalation.js';
import type { MetricsSummary } from '../metrics/metrics.js';
import type { ActionProposal } from '../shared/agents.js';
import type { Customer, ServiceLog, SimilarTicket } from '../shared/support-data.js';
import type { SupportStore } from '../store/support-store.js';
import type { NewTicket, TicketStatus } from './ticket.js';

const faqRoute: TicketRoute = {
  type: 'faq',
  confidence: 0.9,
  probabilities: { faq: 0.9, technical: 0.04, complaint: 0.03, action: 0.03 },
  needsReview: false,
};

const technicalRoute: TicketRoute = {
  type: 'technical',
  confidence: 0.88,
  probabilities: { faq: 0.05, technical: 0.88, complaint: 0.04, action: 0.03 },
  needsReview: false,
};

const complaintRoute: TicketRoute = {
  type: 'complaint',
  confidence: 0.95,
  probabilities: { faq: 0.01, technical: 0.02, complaint: 0.95, action: 0.02 },
  needsReview: false,
};

const actionRoute: TicketRoute = {
  type: 'action',
  confidence: 0.86,
  probabilities: { faq: 0.04, technical: 0.05, complaint: 0.05, action: 0.86 },
  needsReview: false,
};

const proposal: ActionProposal = {
  actionType: 'refund',
  parameters: { amount: 49, currency: 'USD' },
  rationale: 'Duplicate March invoice charge.',
};

function fakeRouter(route: TicketRoute): TicketRouter {
  return { route: vi.fn(async () => route) };
}

function sequentialIds(): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `generated-${next}`;
  };
}

function newTicket(id: string, status: TicketStatus): NewTicket {
  return {
    id,
    customerId: 'cust-1',
    message: 'A ticket message.',
    routeType: 'faq',
    confidence: 0.9,
    probabilities: faqRoute.probabilities,
    needsReview: false,
    status,
  };
}

class MemorySupportStore implements SupportStore {
  readonly tickets = new Map<string, NewTicket & { createdAt: string; updatedAt: string }>();
  readonly approvals = new Map<string, ApprovalRecord>();
  readonly escalations = new Map<string, EscalationRecord>();
  readonly customers = new Map<string, Customer>([
    [
      'cust-1',
      {
        id: 'cust-1',
        name: 'Acme Corp',
        email: 'ops@acme.test',
        plan: 'pro',
        metadata: {},
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  ]);

  async saveTriage(input: Parameters<SupportStore['saveTriage']>[0]): Promise<void> {
    const now = new Date().toISOString();
    this.tickets.set(input.ticket.id, { ...input.ticket, createdAt: now, updatedAt: now });
    if (input.approval) {
      this.approvals.set(input.approval.id, {
        ...input.approval,
        status: 'pending',
        finalText: null,
        editDistance: null,
        reviewer: null,
        executionResult: null,
        createdAt: now,
        decidedAt: null,
        executedAt: null,
      });
    }
    if (input.escalation) {
      this.escalations.set(input.escalation.id, {
        ...input.escalation,
        reviewOutcome: null,
        createdAt: now,
        reviewedAt: null,
      });
    }
  }

  async getApproval(id: string): Promise<ApprovalRecord | null> {
    return this.approvals.get(id) ?? null;
  }

  async listApprovals(status?: ApprovalRecord['status']): Promise<ApprovalRecord[]> {
    return [...this.approvals.values()].filter(
      (approval) => status === undefined || approval.status === status,
    );
  }

  async resolveApproval(
    input: Parameters<SupportStore['resolveApproval']>[0],
  ): Promise<ApprovalRecord | null> {
    const approval = this.approvals.get(input.id);
    if (approval === undefined || approval.status !== 'pending') {
      return null;
    }
    const now = new Date().toISOString();
    const updated: ApprovalRecord = {
      ...approval,
      status: input.decision,
      finalText: input.finalText,
      reviewer: input.reviewer,
      editDistance: input.editDistance,
      decidedAt: now,
    };
    this.approvals.set(input.id, updated);
    const ticket = this.tickets.get(approval.ticketId);
    if (ticket !== undefined) {
      this.tickets.set(ticket.id, { ...ticket, status: input.ticketStatus, updatedAt: now });
    }
    return updated;
  }

  async markApprovalExecuted(id: string, result: unknown): Promise<ApprovalRecord | null> {
    const approval = this.approvals.get(id);
    if (approval === undefined) {
      return null;
    }
    const updated: ApprovalRecord = {
      ...approval,
      executionResult: result,
      executedAt: new Date().toISOString(),
    };
    this.approvals.set(id, updated);
    return updated;
  }

  async reviewEscalation(
    id: string,
    outcome: EscalationRecord['reviewOutcome'],
  ): Promise<EscalationRecord | null> {
    const escalation = this.escalations.get(id);
    if (escalation === undefined || outcome === null) {
      return null;
    }
    const updated: EscalationRecord = {
      ...escalation,
      reviewOutcome: outcome,
      reviewedAt: new Date().toISOString(),
    };
    this.escalations.set(id, updated);
    return updated;
  }

  readonly serviceLogs: ServiceLog[] = [];
  readonly similarTickets: SimilarTicket[] = [];
  readonly metrics: MetricsSummary = {
    totalTickets: 0,
    ticketsByRoute: { faq: 0, technical: 0, complaint: 0, action: 0 },
    drafts: {
      total: 0,
      pending: 0,
      acceptedUnchanged: 0,
      edited: 0,
      rejected: 0,
      averageEditDistance: 0,
      acceptanceRate: 0,
      correctionRate: 0,
      rejectionRate: 0,
    },
    actions: { total: 0, pending: 0, approved: 0, rejected: 0 },
    escalations: { total: 0, correct: 0, incorrect: 0, unreviewed: 0 },
  };

  async getMetrics(): Promise<MetricsSummary> {
    return this.metrics;
  }

  async getCustomer(id: string): Promise<Customer | null> {
    return this.customers.get(id) ?? null;
  }

  async getServiceLogs(): Promise<ServiceLog[]> {
    return this.serviceLogs;
  }

  async searchSimilarTickets(): Promise<SimilarTicket[]> {
    return this.similarTickets;
  }
}

function createAgents(): TriageAgents {
  return {
    faq: { answer: vi.fn(async () => 'FAQ draft') },
    diagnostic: { answer: vi.fn(async () => 'Diagnostic draft') },
    action: { propose: vi.fn(async () => proposal) },
  };
}

describe('TriageTicketUseCase', () => {
  it('creates a reply draft pending approval for FAQ tickets', async () => {
    const store = new MemorySupportStore();
    const agents = createAgents();
    const triage = new TriageTicketUseCase({
      router: fakeRouter(faqRoute),
      agents,
      store,
      generateId: sequentialIds(),
    });

    const result = await triage.execute({
      ticketId: 'ticket-1',
      customerId: 'cust-1',
      message: 'How do I reset my password?',
    });

    expect(result).toEqual({
      status: 'draft_pending_approval',
      ticketId: 'ticket-1',
      route: { type: 'faq' },
      approvalId: 'generated-1',
      draft: 'FAQ draft',
    });
    expect(result.route).not.toHaveProperty('confidence');
    expect(result.route).not.toHaveProperty('probabilities');
    expect(result.route).not.toHaveProperty('needsReview');
    expect(agents.faq.answer).toHaveBeenCalledWith('How do I reset my password?');
    expect(agents.diagnostic.answer).not.toHaveBeenCalled();
    expect(agents.action.propose).not.toHaveBeenCalled();
    expect(store.approvals.get('generated-1')).toMatchObject({
      ticketId: 'ticket-1',
      kind: 'reply',
      proposedText: 'FAQ draft',
      status: 'pending',
    });
    expect(store.tickets.get('ticket-1')?.status).toBe('draft_pending_approval');
  });

  it('creates a diagnostic draft and escalation for technical tickets', async () => {
    const store = new MemorySupportStore();
    const agents = createAgents();
    const triage = new TriageTicketUseCase({
      router: fakeRouter(technicalRoute),
      agents,
      store,
      generateId: sequentialIds(),
    });

    const result = await triage.execute({
      ticketId: 'ticket-2',
      customerId: 'cust-1',
      message: 'Webhook requests are timing out.',
    });

    expect(result).toMatchObject({
      status: 'diagnostic_draft',
      ticketId: 'ticket-2',
      route: { type: 'technical' },
      approvalId: 'generated-1',
      escalationId: 'generated-2',
      draft: 'Diagnostic draft',
    });
    expect(agents.diagnostic.answer).toHaveBeenCalledWith(
      'Customer ID: cust-1\nTicket message:\nWebhook requests are timing out.',
    );
    expect(store.approvals.get('generated-1')).toMatchObject({
      kind: 'diagnostic_draft',
      proposedText: 'Diagnostic draft',
    });
    expect(store.escalations.get('generated-2')).toMatchObject({
      reason: 'technical',
      summary: 'Technical issue from customer cust-1: Webhook requests are timing out.',
    });
    expect(store.tickets.get('ticket-2')?.status).toBe('diagnostic_draft');
  });

  it('escalates complaints directly to a human with customer context', async () => {
    const store = new MemorySupportStore();
    const agents = createAgents();
    const triage = new TriageTicketUseCase({
      router: fakeRouter(complaintRoute),
      agents,
      store,
      generateId: sequentialIds(),
    });

    const result = await triage.execute({
      ticketId: 'ticket-3',
      customerId: 'cust-1',
      message: 'This is unacceptable, I want to cancel.',
    });

    expect(result).toEqual({
      status: 'escalated',
      ticketId: 'ticket-3',
      route: { type: 'complaint' },
      escalationId: 'generated-1',
      summary: 'Complaint from customer Acme Corp (pro): This is unacceptable, I want to cancel.',
    });
    expect(agents.faq.answer).not.toHaveBeenCalled();
    expect(agents.diagnostic.answer).not.toHaveBeenCalled();
    expect(agents.action.propose).not.toHaveBeenCalled();
    expect(store.approvals.size).toBe(0);
    expect(store.escalations.get('generated-1')).toMatchObject({
      reason: 'complaint',
    });
    expect(store.tickets.get('ticket-3')?.status).toBe('escalated');
  });

  it('stores an action proposal pending explicit human approval', async () => {
    const store = new MemorySupportStore();
    const agents = createAgents();
    const triage = new TriageTicketUseCase({
      router: fakeRouter(actionRoute),
      agents,
      store,
      generateId: sequentialIds(),
    });

    const result = await triage.execute({
      ticketId: 'ticket-4',
      customerId: 'cust-1',
      message: 'Please refund the duplicate charge.',
    });

    expect(result).toEqual({
      status: 'action_pending_approval',
      ticketId: 'ticket-4',
      route: { type: 'action' },
      approvalId: 'generated-1',
      action: proposal,
    });
    expect(agents.action.propose).toHaveBeenCalledWith({
      customerId: 'cust-1',
      message: 'Please refund the duplicate charge.',
    });
    expect(store.approvals.get('generated-1')).toMatchObject({
      kind: 'action',
      proposedText: null,
      actionPayload: proposal,
      status: 'pending',
    });
    expect(store.tickets.get('ticket-4')?.status).toBe('action_pending_approval');
  });
});

function createService() {
  const store = new MemorySupportStore();
  const sideEffects = {
    sendReply: vi.fn(async () => {}),
    executeAction: vi.fn(async () => ({ executed: true })),
  };
  return { store, sideEffects, service: new ApprovalService(store, sideEffects) };
}

async function seedPending(store: MemorySupportStore, kind: ApprovalRecord['kind']): Promise<void> {
  let ticketStatus: TicketStatus = 'diagnostic_draft';
  if (kind === 'reply') {
    ticketStatus = 'draft_pending_approval';
  } else if (kind === 'action') {
    ticketStatus = 'action_pending_approval';
  }
  await store.saveTriage({
    ticket: newTicket('ticket-1', ticketStatus),
    approval: {
      id: 'approval-1',
      ticketId: 'ticket-1',
      kind,
      proposedText: kind === 'action' ? null : 'Original draft',
      actionPayload: kind === 'action' ? proposal : null,
    },
  });
}

describe('ApprovalService', () => {
  it('sends an unchanged approved reply and records acceptance', async () => {
    const { store, sideEffects, service } = createService();
    await seedPending(store, 'reply');

    const result = await service.decide('approval-1', { decision: 'approve', reviewer: 'ana' });

    expect(result.executed).toBe(true);
    expect(sideEffects.sendReply).toHaveBeenCalledWith('ticket-1', 'Original draft');
    expect(store.approvals.get('approval-1')).toMatchObject({
      status: 'approved',
      finalText: 'Original draft',
      reviewer: 'ana',
      editDistance: 0,
      executionResult: { sent: true },
    });
    expect(store.tickets.get('ticket-1')?.status).toBe('reply_sent');
  });

  it('stores the edited reply and correction distance', async () => {
    const { store, sideEffects, service } = createService();
    await seedPending(store, 'reply');

    const result = await service.decide('approval-1', {
      decision: 'approve',
      finalText: 'Original draft, with extra detail.',
      reviewer: 'ana',
    });

    expect(result.executed).toBe(true);
    expect(sideEffects.sendReply).toHaveBeenCalledWith(
      'ticket-1',
      'Original draft, with extra detail.',
    );
    expect(store.approvals.get('approval-1')?.editDistance).toBeGreaterThan(0);
    expect(store.approvals.get('approval-1')?.finalText).toBe('Original draft, with extra detail.');
  });

  it('rejects without sending or executing anything', async () => {
    const { store, sideEffects, service } = createService();
    await seedPending(store, 'reply');

    const result = await service.decide('approval-1', { decision: 'reject', reviewer: 'ana' });

    expect(result.executed).toBe(false);
    expect(sideEffects.sendReply).not.toHaveBeenCalled();
    expect(sideEffects.executeAction).not.toHaveBeenCalled();
    expect(store.approvals.get('approval-1')).toMatchObject({
      status: 'rejected',
      finalText: null,
      editDistance: null,
    });
    expect(store.tickets.get('ticket-1')?.status).toBe('rejected');
  });

  it('executes an action only after approval', async () => {
    const { store, sideEffects, service } = createService();
    await seedPending(store, 'action');

    expect(sideEffects.executeAction).not.toHaveBeenCalled();
    const result = await service.decide('approval-1', { decision: 'approve', reviewer: 'ana' });

    expect(result.executed).toBe(true);
    expect(sideEffects.executeAction).toHaveBeenCalledWith('ticket-1', proposal);
    expect(store.approvals.get('approval-1')).toMatchObject({
      status: 'approved',
      executionResult: { executed: true },
    });
    expect(store.tickets.get('ticket-1')?.status).toBe('action_executed');
  });

  it('hands diagnostic drafts to the human without sending a reply', async () => {
    const { store, sideEffects, service } = createService();
    await seedPending(store, 'diagnostic_draft');

    const result = await service.decide('approval-1', { decision: 'approve', reviewer: 'ana' });

    expect(result.executed).toBe(false);
    expect(sideEffects.sendReply).not.toHaveBeenCalled();
    expect(sideEffects.executeAction).not.toHaveBeenCalled();
    expect(store.tickets.get('ticket-1')?.status).toBe('handed_to_human');
  });

  it('does not execute or decide the same approval twice', async () => {
    const { store, sideEffects, service } = createService();
    await seedPending(store, 'reply');

    await service.decide('approval-1', { decision: 'approve' });
    await expect(service.decide('approval-1', { decision: 'approve' })).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(sideEffects.sendReply).toHaveBeenCalledTimes(1);
  });

  it('returns 404 for an unknown approval', async () => {
    const { service } = createService();

    await expect(service.decide('missing', { decision: 'approve' })).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

describe('EscalationService', () => {
  it('records whether an escalation was correct or incorrect', async () => {
    const store = new MemorySupportStore();
    await store.saveTriage({
      ticket: newTicket('ticket-1', 'escalated'),
      escalation: {
        id: 'escalation-1',
        ticketId: 'ticket-1',
        summary: 'Complaint from customer',
        reason: 'complaint',
      },
    });
    const service = new EscalationService(store);

    const reviewed = await service.review('escalation-1', 'incorrect');

    expect(reviewed).toMatchObject({
      id: 'escalation-1',
      reviewOutcome: 'incorrect',
    });
    expect(reviewed.reviewedAt).not.toBeNull();
    await expect(service.review('missing', 'correct')).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('editDistance', () => {
  it('returns 0 for identical strings and the minimum edits otherwise', () => {
    expect(editDistance('same', 'same')).toBe(0);
    expect(editDistance('kitten', 'sitting')).toBe(3);
  });
});
