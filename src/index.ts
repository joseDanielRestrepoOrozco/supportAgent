import { z } from 'zod';
import { createRagAgent } from './agents/rag/index.js';
import { createApp } from './api/app.js';
import { loadRouterConfig } from './core/config.js';
import { createTicketRouter, LayaClassifier } from './router/index.js';

const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .parse(process.env.PORT ?? 3000);

const routerConfig = loadRouterConfig();
const router = createTicketRouter({
  classifier: new LayaClassifier(routerConfig),
  minConfidence: routerConfig.minConfidence,
});
const agent = await createRagAgent();
const server = createApp({ agent, router }).listen(port, () => {
  process.stdout.write(`API listening on http://localhost:${port}\n`);
});

async function shutdown(): Promise<void> {
  try {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
    await agent.close();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Error: ${message}\n`);
    process.exitCode = 1;
  }
}

process.once('SIGINT', () => {
  shutdown();
});
process.once('SIGTERM', () => {
  shutdown();
});
