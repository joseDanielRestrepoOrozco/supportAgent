import type { ChoiceClassifier, ChoiceQuestion } from './classifier.js';

export const TICKET_TYPES = ['faq', 'technical', 'complaint', 'action'] as const;
export type TicketType = (typeof TICKET_TYPES)[number];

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

function isTicketType(value: string): value is TicketType {
  return (TICKET_TYPES as readonly string[]).includes(value);
}

export function createTicketRouter(options: TicketRouterOptions): TicketRouter {
  const { classifier, minConfidence } = options;

  return {
    async route(ticket) {
      const decision = await classifier.decide(ticket, TICKET_QUESTION);
      if (!isTicketType(decision.choice)) {
        throw new Error(`Unknown ticket type "${decision.choice}".`);
      }

      return {
        type: decision.choice,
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
