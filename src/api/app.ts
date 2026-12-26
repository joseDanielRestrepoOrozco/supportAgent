import express, { type Express } from 'express';
import type { RagAgent } from '../agents/rag/index.js';
import type { TicketRouter } from '../router/index.js';

export interface AppDependencies {
  readonly agent: Pick<RagAgent, 'answer'>;
  readonly router: TicketRouter;
}

export function createApp({ agent, router }: AppDependencies): Express {
  const app = express();
  app.use(express.json());

  app.get('/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  app.post('/rag/query', async (request, response) => {
    const body: unknown = request.body;
    const prompt =
      typeof body === 'object' && body !== null && 'prompt' in body ? body.prompt : undefined;
    if (typeof prompt !== 'string' || prompt.trim().length === 0) {
      response.status(400).json({ error: 'prompt must be a non-empty string.' });
      return;
    }

    try {
      const route = await router.route(prompt);
      const useRag = !route.needsReview && (route.type === 'faq' || route.type === 'technical');
      if (!useRag) {
        response.json({ route, text: null });
        return;
      }
      const text = await agent.answer(prompt);
      response.json({ route, text });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      response.status(500).json({ error: message });
    }
  });

  return app;
}
