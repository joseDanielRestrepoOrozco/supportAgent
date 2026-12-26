import { z } from 'zod';
import type { ChoiceClassifier, ChoiceQuestion } from './classifier.js';

export const TICKET_TYPES = ['faq', 'technical', 'complaint', 'action'] as const;
const ticketTypeSchema = z.enum(TICKET_TYPES);
export type TicketType = z.infer<typeof ticketTypeSchema>;

export const TICKET_QUESTION: ChoiceQuestion = {
  id: 'ticket_type',
  instructions: 'Which type of support ticket is this message?',
  criteria: {
    faq: 'general questions, how-to guides, product or policy information',
    technical: 'bugs, errors, outages, integrations, login problems',
    complaint: 'dissatisfaction, bad experiences, escalations, cancellation threats',
    action: 'requests to perform a concrete task such as refunds, cancellations or account changes',
  },
};

export interface TicketRoute {
  readonly type: TicketType;
  readonly confidence: number;
  readonly probabilities: Readonly<Record<TicketType, number>>;
  readonly needsReview: boolean;
}

export interface TicketRouter {
  route(ticket: string): Promise<TicketRoute>;
}

export interface TicketRouterOptions {
  readonly classifier: ChoiceClassifier;
  readonly minConfidence: number;
}

export function createTicketRouter(options: TicketRouterOptions): TicketRouter {
  const { classifier, minConfidence } = options;

  return {
    async route(ticket) {
      const decision = await classifier.decide(ticket, TICKET_QUESTION);
      const type = ticketTypeSchema.safeParse(decision.choice);
      if (!type.success) {
        throw new Error(`Unknown ticket type "${decision.choice}".`);
      }

      return {
        type: type.data,
        confidence: decision.confidence,
        probabilities: {
          faq: decision.probabilities.faq ?? 0,
          technical: decision.probabilities.technical ?? 0,
          complaint: decision.probabilities.complaint ?? 0,
          action: decision.probabilities.action ?? 0,
        },
        needsReview: decision.confidence < minConfidence,
      };
    },
  };
}
