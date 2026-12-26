import express, { type Express } from 'express';
import { z } from 'zod';
import type { RagAgent } from '../agents/rag/index.js';
import type { TicketRouter } from '../router/index.js';

export interface AppDependencies {
  readonly agent: Pick<RagAgent, 'answer'>;
  readonly router: TicketRouter;
}

const queryRequestSchema = z.object({
  prompt: z.string().refine((prompt) => prompt.trim().length > 0),
});

export function createApp({ agent, router }: AppDependencies): Express {
  const app = express();
  app.use(express.json());

  app.get('/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  app.post('/rag/query', async (request, response) => {
    const parsedBody = queryRequestSchema.safeParse(request.body);
    if (!parsedBody.success) {
      response.status(400).json({ error: 'prompt must be a non-empty string.' });
      return;
    }
    const { prompt } = parsedBody.data;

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
