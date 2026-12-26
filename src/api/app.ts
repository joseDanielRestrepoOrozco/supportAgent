import express, { type Express, type Response } from 'express';
import { z } from 'zod';
import type { TriageTicketUseCase } from '../router/index.js';
import type { ApprovalService } from '../router/approval-service.js';
import AppError from '../router/errors.js';
import type EscalationService from '../router/escalation-service.js';
import type MetricsService from '../router/metrics-service.js';
import { APPROVAL_STATUSES, ESCALATION_REVIEW_OUTCOMES } from '../router/types.js';

export interface AppDependencies {
  readonly triage: Pick<TriageTicketUseCase, 'execute'>;
  readonly approvals: Pick<ApprovalService, 'list' | 'get' | 'decide'>;
  readonly escalations: Pick<EscalationService, 'review'>;
  readonly metrics: Pick<MetricsService, 'summary'>;
}

const triageRequestSchema = z.object({
  ticketId: z.string().trim().min(1).optional(),
  customerId: z.string().trim().min(1),
  message: z.string().refine((message) => message.trim().length > 0),
});

const approvalDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  finalText: z.string().optional(),
  reviewer: z.string().optional(),
});

const approvalListQuerySchema = z.object({
  status: z.enum(APPROVAL_STATUSES).optional(),
});

const escalationReviewSchema = z.object({
  reviewOutcome: z.enum(ESCALATION_REVIEW_OUTCOMES),
});

const idSchema = z.string().uuid();

function validationError(response: Response, error: z.ZodError): void {
  response.status(400).json({ error: error.issues[0]?.message ?? 'Invalid request.' });
}

function handleError(response: Response, error: unknown): void {
  if (error instanceof AppError) {
    response.status(error.statusCode).json({ error: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  response.status(500).json({ error: message });
}

export function createApp(dependencies: AppDependencies): Express {
  const { triage, approvals, escalations, metrics } = dependencies;
  const app = express();
  app.use(express.json());

  app.get('/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  app.post('/tickets/triage', async (request, response) => {
    
    const parsed = triageRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      validationError(response, parsed.error);
      return;
    }
    try {
      const { ticketId, customerId, message } = parsed.data;
      const result = await triage.execute({
        ...(ticketId === undefined ? {} : { ticketId }),
        customerId,
        message,
      });
      response.json(result);
    } catch (error) {
      handleError(response, error);
    }
  });

  app.get('/approvals', async (request, response) => {
    const parsed = approvalListQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      validationError(response, parsed.error);
      return;
    }
    try {
      const records = await approvals.list(parsed.data.status);
      response.json({ approvals: records });
    } catch (error) {
      handleError(response, error);
    }
  });

  app.get('/approvals/:id', async (request, response) => {
    const parsedId = idSchema.safeParse(request.params.id);
    if (!parsedId.success) {
      response.status(400).json({ error: 'Invalid approval id.' });
      return;
    }
    try {
      response.json(await approvals.get(parsedId.data));
    } catch (error) {
      handleError(response, error);
    }
  });

  app.post('/approvals/:id', async (request, response) => {
    const parsedId = idSchema.safeParse(request.params.id);
    if (!parsedId.success) {
      response.status(400).json({ error: 'Invalid approval id.' });
      return;
    }
    const parsedBody = approvalDecisionSchema.safeParse(request.body);
    if (!parsedBody.success) {
      validationError(response, parsedBody.error);
      return;
    }
    try {
      const { decision, finalText, reviewer } = parsedBody.data;
      const result = await approvals.decide(parsedId.data, {
        decision,
        ...(finalText === undefined ? {} : { finalText }),
        ...(reviewer === undefined ? {} : { reviewer }),
      });
      response.json(result);
    } catch (error) {
      handleError(response, error);
    }
  });

  app.post('/escalations/:id/review', async (request, response) => {
    const parsedId = idSchema.safeParse(request.params.id);
    if (!parsedId.success) {
      response.status(400).json({ error: 'Invalid escalation id.' });
      return;
    }
    const parsedBody = escalationReviewSchema.safeParse(request.body);
    if (!parsedBody.success) {
      validationError(response, parsedBody.error);
      return;
    }
    try {
      response.json(await escalations.review(parsedId.data, parsedBody.data.reviewOutcome));
    } catch (error) {
      handleError(response, error);
    }
  });

  app.get('/metrics/summary', async (_request, response) => {
    try {
      response.json(await metrics.summary());
    } catch (error) {
      handleError(response, error);
    }
  });

  return app;
}
