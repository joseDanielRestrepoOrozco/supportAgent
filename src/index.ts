import { z } from 'zod';
import { Pool } from 'pg';
import { propagateAttributes, startActiveObservation } from '@langfuse/tracing';
import { createSupportAgents, type SupportAgents } from './agents/index.js';
import { createApp } from './api/app.js';
import { loadDatabaseConfig, loadLangfuseConfig, loadRouterConfig } from './core/config.js';
import { startLangfuseTracing } from './core/langfuse.js';
import {
  ApprovalService,
  createConsoleSideEffects,
  createTicketRouter,
  EscalationService,
  LayaClassifier,
  MetricsService,
  PostgresSupportStore,
  TriageTicketUseCase,
  type TicketRouter,
  type TriageTicketInput,
} from './router/index.js';

function traceTicketRouter(router: TicketRouter, model: string | undefined): TicketRouter {
  return {
    route(ticket) {
      return startActiveObservation(
        'classify-ticket',
        async (observation) => {
          observation.update({
            input: { message: ticket },
            metadata: {
              classifier: 'laya',
              ...(model === undefined ? {} : { model }),
            },
          });
          const route = await router.route(ticket);
          observation.update({
            output: { type: route.type },
            metadata: {
              confidence: route.confidence,
              needsReview: route.needsReview,
              probabilities: route.probabilities,
            },
          });
          return route;
        },
        { asType: 'span' },
      );
    },
  };
}

function traceTriage(
  triage: Pick<TriageTicketUseCase, 'execute'>,
): Pick<TriageTicketUseCase, 'execute'> {
  return {
    execute(input: TriageTicketInput) {
      return propagateAttributes(
        {
          traceName: 'triage-support-ticket',
          userId: input.customerId,
          tags: ['ticket-triage'],
          metadata: {
            feature: 'ticket-triage',
            customerId: input.customerId,
            ...(input.ticketId === undefined ? {} : { ticketId: input.ticketId }),
          },
          ...(input.ticketId === undefined ? {} : { sessionId: input.ticketId }),
        },
        async () =>
          startActiveObservation(
            'triage-support-ticket',
            async (observation) => {
              observation.update({
                input: {
                  ...(input.ticketId === undefined ? {} : { ticketId: input.ticketId }),
                  customerId: input.customerId,
                  message: input.message,
                },
                metadata: { feature: 'ticket-triage' },
              });
              const result = await triage.execute(input);
              observation.update({ output: result });
              return result;
            },
            { asType: 'agent' },
          ),
      );
    },
  };
}

const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .parse(process.env.PORT ?? 3000);

const langfuse = startLangfuseTracing(loadLangfuseConfig());
const routerConfig = loadRouterConfig();
const router = traceTicketRouter(
  createTicketRouter({
    classifier: new LayaClassifier(routerConfig),
    minConfidence: routerConfig.minConfidence,
  }),
  routerConfig.model,
);

const pool = new Pool({ connectionString: loadDatabaseConfig().url });
const store = new PostgresSupportStore(pool);
let agents: SupportAgents;
try {
  agents = await createSupportAgents(store);
} catch (error) {
  await pool.end();
  await langfuse.shutdown();
  throw error;
}

const triage = traceTriage(new TriageTicketUseCase({ router, agents, store }));
const approvals = new ApprovalService(store, createConsoleSideEffects());
const escalations = new EscalationService(store);
const metrics = new MetricsService(store);

const server = createApp({ triage, approvals, escalations, metrics }).listen(port, () => {
  process.stdout.write(`API listening on http://localhost:${port}\n`);
});

function reportShutdownError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Error: ${message}\n`);
  process.exitCode = 1;
}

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
    reportShutdownError(error);
  } finally {
    try {
      await langfuse.shutdown();
    } catch (error) {
      reportShutdownError(error);
    }
  }
}

process.once('SIGINT', () => {
  shutdown();
});
process.once('SIGTERM', () => {
  shutdown();
});
