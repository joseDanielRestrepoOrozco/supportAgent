import { once } from 'node:events';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TicketRoute } from '../router/ticket-router.js';
import type { TriageResult } from '../router/ticket-triage.js';
import type { ApprovalRecord } from '../router/types.js';
import AppError from '../router/errors.js';
import { createApp, type AppDependencies } from './app.js';

const servers: Server[] = [];

const defaultRoute: TicketRoute = {
  type: 'faq',
  confidence: 0.9,
  probabilities: { faq: 0.9, technical: 0.04, complaint: 0.03, action: 0.03 },
  needsReview: false,
};

async function startApp(overrides: Partial<AppDependencies> = {}): Promise<string> {
  const server = createApp({
    triage: {
      execute: vi.fn(async () => {
        throw new Error('triage not configured');
      }),
    },
    approvals: {
      list: vi.fn(async () => []),
      get: vi.fn(async () => {
        throw new Error('approvals not configured');
      }),
      decide: vi.fn(async () => {
        throw new Error('approvals not configured');
      }),
    },
    escalations: {
      review: vi.fn(async () => {
        throw new Error('escalations not configured');
      }),
    },
    metrics: {
      summary: vi.fn(async () => ({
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
      })),
    },
    ...overrides,
  }).listen(0, '127.0.0.1');
  servers.push(server);
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Expected a TCP address.');
  }
  return `http://127.0.0.1:${address.port}`;
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    ),
  );
});

describe('API', () => {
  it('responds to health checks', async () => {
    const baseUrl = await startApp();

    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('delegates ticket triage and validates the body', async () => {
    const result: TriageResult = {
      status: 'escalated',
      ticketId: 'ticket-1',
      route: defaultRoute,
      escalationId: 'escalation-1',
      summary: 'Complaint from customer cust-1: I want to cancel.',
    };
    const execute = vi.fn(async () => result);
    const baseUrl = await startApp({ triage: { execute } });

    const response = await fetch(`${baseUrl}/tickets/triage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customerId: 'cust-1',
        message: 'I want to cancel.',
      }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(result);
    expect(execute).toHaveBeenCalledWith({
      customerId: 'cust-1',
      message: 'I want to cancel.',
    });

    const badResponse = await fetch(`${baseUrl}/tickets/triage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ customerId: 'cust-1', message: '   ' }),
    });
    expect(badResponse.status).toBe(400);
  });

  it('returns 503 when the ticket classifier is unavailable', async () => {
    const execute = vi.fn(async () => {
      throw new AppError(503, 'Ticket classification service is unavailable.');
    });
    const baseUrl = await startApp({ triage: { execute } });

    const response = await fetch(`${baseUrl}/tickets/triage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customerId: 'cust-1',
        message: 'How do I reset my password?',
      }),
    });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: 'Ticket classification service is unavailable.',
    });
  });

  it('returns an approval decision and enforces id validation', async () => {
    const approval: ApprovalRecord = {
      id: '00000000-0000-4000-8000-000000000001',
      ticketId: 'ticket-1',
      kind: 'reply',
      status: 'approved',
      proposedText: 'Draft',
      actionPayload: null,
      finalText: 'Draft',
      editDistance: 0,
      reviewer: 'ana',
      executionResult: { sent: true },
      createdAt: '2026-01-01T00:00:00.000Z',
      decidedAt: '2026-01-01T00:01:00.000Z',
      executedAt: '2026-01-01T00:01:00.000Z',
    };
    const decide = vi.fn(async () => ({ approval, executed: true }));
    const baseUrl = await startApp({
      approvals: {
        list: vi.fn(async () => []),
        get: vi.fn(async () => approval),
        decide,
      },
    });

    const response = await fetch(`${baseUrl}/approvals/${approval.id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'approve', reviewer: 'ana' }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ approval, executed: true });
    expect(decide).toHaveBeenCalledWith(approval.id, {
      decision: 'approve',
      reviewer: 'ana',
    });

    const badResponse = await fetch(`${baseUrl}/approvals/not-a-uuid`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(badResponse.status).toBe(400);
  });

  it('exposes the metrics summary', async () => {
    const summary = {
      totalTickets: 2,
      ticketsByRoute: { faq: 1, technical: 1, complaint: 0, action: 0 },
      drafts: {
        total: 2,
        pending: 0,
        acceptedUnchanged: 1,
        edited: 1,
        rejected: 0,
        averageEditDistance: 4,
        acceptanceRate: 1,
        correctionRate: 0.5,
        rejectionRate: 0,
      },
      actions: { total: 0, pending: 0, approved: 0, rejected: 0 },
      escalations: { total: 1, correct: 1, incorrect: 0, unreviewed: 0 },
    };
    const baseUrl = await startApp({
      metrics: { summary: vi.fn(async () => summary) },
    });

    const response = await fetch(`${baseUrl}/metrics/summary`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(summary);
  });
});
