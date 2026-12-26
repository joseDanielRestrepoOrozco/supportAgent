import { describe, expect, it, vi } from 'vitest';
import type { ChoiceClassifier } from './classifier.js';
import { createTicketRouter, TICKET_QUESTION } from './ticket-router.js';

function classifierReturning(
  decision: Awaited<ReturnType<ChoiceClassifier['decide']>>,
): ChoiceClassifier {
  return { decide: vi.fn(async () => decision) };
}

describe('createTicketRouter', () => {
  it('maps a confident decision to its ticket type', async () => {
    const classifier = classifierReturning({
      choice: 'complaint',
      confidence: 0.92,
      probabilities: { faq: 0.02, technical: 0.04, complaint: 0.92, action: 0.02 },
    });
    const router = createTicketRouter({ classifier, minConfidence: 0.7 });

    const result = await router.route('This is unacceptable, cancel my plan.');

    expect(result).toEqual({
      type: 'complaint',
      confidence: 0.92,
      probabilities: { faq: 0.02, technical: 0.04, complaint: 0.92, action: 0.02 },
      needsReview: false,
    });
    expect(classifier.decide).toHaveBeenCalledWith(
      'This is unacceptable, cancel my plan.',
      TICKET_QUESTION,
    );
  });

  it('flags low-confidence decisions for review', async () => {
    const classifier = classifierReturning({
      choice: 'action',
      confidence: 0.51,
      probabilities: { faq: 0.1, technical: 0.2, complaint: 0.19, action: 0.51 },
    });
    const router = createTicketRouter({ classifier, minConfidence: 0.7 });

    const result = await router.route('Can I get a refund?');

    expect(result.type).toBe('action');
    expect(result.needsReview).toBe(true);
  });

  it('rejects a choice outside the ticket types', async () => {
    const classifier = classifierReturning({
      choice: 'sales',
      confidence: 0.9,
      probabilities: {},
    });
    const router = createTicketRouter({ classifier, minConfidence: 0.7 });

    await expect(router.route('Hello')).rejects.toThrow('Unknown ticket type "sales".');
  });
});
