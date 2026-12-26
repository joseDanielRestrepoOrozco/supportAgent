import { z } from 'zod';
import { Pool } from 'pg';
import { createSupportAgents, type SupportAgents } from './agents/index.js';
import { createApp } from './api/app.js';
import { loadDatabaseConfig, loadRouterConfig } from './core/config.js';
import { createTicketRouter, LayaClassifier, TriageTicketUseCase } from './router/index.js';
import { ApprovalService } from './router/approval-service.js';
import EscalationService from './router/escalation-service.js';
import MetricsService from './router/metrics-service.js';
import PostgresSupportStore from './router/postgres-store.js';
import { createConsoleSideEffects } from './router/side-effects.js';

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

const pool = new Pool({ connectionString: loadDatabaseConfig().url });
const store = new PostgresSupportStore(pool);
let agents: SupportAgents;
try {
  agents = await createSupportAgents(store);
} catch (error) {
  await pool.end();
  throw error;
}

const triage = new TriageTicketUseCase({ router, agents, store });
const approvals = new ApprovalService(store, createConsoleSideEffects());
const escalations = new EscalationService(store);
const metrics = new MetricsService(store);

const server = createApp({ triage, approvals, escalations, metrics }).listen(port, () => {
  process.stdout.write(`API listening on http://localhost:${port}\n`);
});

async function shutdown(): Promise<void> {
  try {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
    await agents.close();
    await pool.end();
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
