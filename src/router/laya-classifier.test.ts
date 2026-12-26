import { describe, expect, it, vi } from 'vitest';
import { LayaClassifier } from './laya-classifier.js';
import type { ChoiceQuestion } from './classifier.js';

const question: ChoiceQuestion = {
  id: 'ticket_type',
  instructions: 'Which type of support ticket is this?',
  criteria: { billing: 'invoices and refunds', technical: 'bugs and outages' },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('LayaClassifier', () => {
  it('sends the Jev-compatible request and normalizes the choice answer', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        model: 'laya-rl-agent',
        answers: {
          ticket_type: {
            type: 'choice',
            choice: 'billing',
            probabilities: { billing: 0.91, technical: 0.09 },
            confidence: 0.91,
            answer_confidence: 0.91,
          },
        },
      }),
    );
    const classifier = new LayaClassifier({
      baseUrl: 'http://laya.test/',
      apiKey: 'secret',
      model: 'english',
      fetch: fetchMock as unknown as typeof fetch,
    });

    const result = await classifier.decide('Please refund my invoice.', question);

    expect(result).toEqual({
      choice: 'billing',
      confidence: 0.91,
      probabilities: { billing: 0.91, technical: 0.09 },
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const call = fetchMock.mock.calls[0];
    if (call === undefined) {
      throw new Error('Expected a fetch call.');
    }
    const [url, init] = call as unknown as [string, RequestInit];
    expect(url).toBe('http://laya.test/v1/systemone');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'content-type': 'application/json',
      authorization: 'Bearer secret',
    });
    expect(JSON.parse(init.body as string)).toEqual({
      state: 'Please refund my invoice.',
      model: 'english',
      questions: {
        ticket_type: {
          type: 'choice',
          instructions: question.instructions,
          criteria: question.criteria,
        },
      },
    });
  });

  it('falls back to the Jev confidence field and omits auth and model when unset', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        answers: {
          ticket_type: {
            choice: 'technical',
            probabilities: { billing: 0.2, technical: 0.8 },
            confidence: 0.8,
          },
        },
      }),
    );
    const classifier = new LayaClassifier({
      baseUrl: 'http://laya.test',
      fetch: fetchMock as unknown as typeof fetch,
    });

    const result = await classifier.decide('Login returns a 500 error.', question);

    expect(result.confidence).toBe(0.8);
    const call = fetchMock.mock.calls[0];
    if (call === undefined) {
      throw new Error('Expected a fetch call.');
    }
    const [, init] = call as unknown as [string, RequestInit];
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(init.body as string)).not.toHaveProperty('model');
  });

  it('surfaces the server error detail', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ detail: 'bad question' }, 422));
    const classifier = new LayaClassifier({
      baseUrl: 'http://laya.test',
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(classifier.decide('Hello', question)).rejects.toThrow(
      'Laya request failed (422): bad question',
    );
  });

  it('reports when the classification service is unavailable', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const classifier = new LayaClassifier({
      baseUrl: 'http://laya.test',
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(classifier.decide('Hello', question)).rejects.toMatchObject({
      statusCode: 503,
      message: 'Ticket classification service is unavailable.',
    });
  });

  it('reports a timeout when the classification service does not answer', async () => {
    const fetchMock = vi.fn(async () => {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    });
    const classifier = new LayaClassifier({
      baseUrl: 'http://laya.test',
      timeoutMs: 1500,
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(classifier.decide('Hello', question)).rejects.toMatchObject({
      statusCode: 503,
      message: 'Ticket classification service timed out after 1500ms.',
    });
  });

  it('rejects malformed answers', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        answers: {
          ticket_type: {
            choice: 'sales',
            probabilities: { billing: 0.1, technical: 0.9 },
            confidence: 0.9,
          },
        },
      }),
    );
    const classifier = new LayaClassifier({
      baseUrl: 'http://laya.test',
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(classifier.decide('Hello', question)).rejects.toThrow('unexpected choice');
  });
});
