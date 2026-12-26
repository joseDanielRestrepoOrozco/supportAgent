import { once } from 'node:events';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TicketRoute, TicketRouter } from '../router/index.js';
import { createApp } from './app.js';

const servers: Server[] = [];

const defaultRoute: TicketRoute = {
  type: 'faq',
  confidence: 0.9,
  probabilities: { faq: 0.9, technical: 0.04, complaint: 0.03, action: 0.03 },
  needsReview: false,
};

function fakeRouter(route: TicketRoute = defaultRoute): TicketRouter {
  return { route: vi.fn(async () => route) };
}

async function startApp(
  agent: { answer: (prompt: string) => Promise<string> },
  router: TicketRouter = fakeRouter(),
): Promise<string> {
  const server = createApp({ agent, router }).listen(0, '127.0.0.1');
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
    const baseUrl = await startApp({ answer: vi.fn() });

    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('rejects an empty RAG prompt', async () => {
    const answer = vi.fn();
    const baseUrl = await startApp({ answer });

    const response = await fetch(`${baseUrl}/rag/query`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: '   ' }),
    });

    expect(response.status).toBe(400);
    expect(answer).not.toHaveBeenCalled();
  });

  it('answers with RAG only for faq and technical tickets without review', async () => {
    const answer = vi.fn(async () => 'Should not be called.');
    const routes: TicketRoute[] = [
      { ...defaultRoute, type: 'complaint', needsReview: false },
      { ...defaultRoute, type: 'action', needsReview: false },
      { ...defaultRoute, needsReview: true },
      { ...defaultRoute, type: 'technical', needsReview: true },
    ];

    const results = await Promise.all(
      routes.map(async (route) => {
        const baseUrl = await startApp({ answer }, fakeRouter(route));
        const response = await fetch(`${baseUrl}/rag/query`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ prompt: 'This is unacceptable, cancel my plan.' }),
        });
        return { route, status: response.status, body: await response.json() };
      }),
    );

    for (const { route, status, body } of results) {
      expect(status).toBe(200);
      expect(body).toEqual({ route, text: null });
    }
    expect(answer).not.toHaveBeenCalled();
  });

  it('routes the ticket before asking the RAG agent', async () => {
    const order: string[] = [];
    const route = vi.fn(async () => {
      order.push('router');
      return defaultRoute;
    });
    const answer = vi.fn(async () => {
      order.push('agent');
      return 'Use the reset endpoint.';
    });
    const baseUrl = await startApp({ answer }, { route });

    const response = await fetch(`${baseUrl}/rag/query`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'How do I reset my password?' }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ route: defaultRoute, text: 'Use the reset endpoint.' });
    expect(route).toHaveBeenCalledWith('How do I reset my password?');
    expect(answer).toHaveBeenCalledWith('How do I reset my password?');
    expect(order).toEqual(['router', 'agent']);
  });

  it('does not call the RAG agent when routing fails', async () => {
    const answer = vi.fn();
    const route = vi.fn(async () => {
      throw new Error('Decision service unavailable.');
    });
    const baseUrl = await startApp({ answer }, { route });

    const response = await fetch(`${baseUrl}/rag/query`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'How do I reset my password?' }),
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Decision service unavailable.' });
    expect(answer).not.toHaveBeenCalled();
  });
});
