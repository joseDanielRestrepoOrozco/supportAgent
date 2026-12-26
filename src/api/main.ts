import { createRagAgent } from '../agents/rag/index.js';
import { loadRouterConfig } from '../core/config.js';
import { createTicketRouter, LayaClassifier } from '../router/index.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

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
