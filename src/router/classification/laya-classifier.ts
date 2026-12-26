import { z } from 'zod';
import type { ChoiceClassifier, ChoiceDecision, ChoiceQuestion } from './classifier.js';
import AppError from '../shared/errors.js';

export interface LayaClassifierOptions {
  readonly baseUrl: string;
  readonly apiKey?: string;
  readonly model?: string;
  readonly timeoutMs?: number;
  readonly fetch?: typeof fetch;
}

const errorDetailSchema = z.union([
  z.object({ detail: z.string() }).transform(({ detail }) => detail),
  z.object({ error: z.object({ message: z.string() }) }).transform(({ error }) => error.message),
]);

const probabilitySchema = z.number().min(0).max(1);

const answerSchema = z.object({
  choice: z.string(),
  probabilities: z.record(z.string(), probabilitySchema),
  answer_confidence: probabilitySchema.optional(),
  confidence: probabilitySchema.optional(),
});

const responseSchema = z.object({
  answers: z.record(z.string(), answerSchema),
});

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const parsed = errorDetailSchema.safeParse(await response.json());
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Non-JSON error bodies fall back to the status line.
  }
  return response.statusText || 'request failed';
}

function parseDecision(payload: unknown, question: ChoiceQuestion): ChoiceDecision {
  const parsed = responseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error('Laya returned a malformed response.');
  }

  const answer = parsed.data.answers[question.id];
  if (answer === undefined) {
    throw new Error(`Laya response is missing the answer for "${question.id}".`);
  }
  if (!(answer.choice in question.criteria)) {
    throw new Error(`Laya returned an unexpected choice for "${question.id}".`);
  }

  const confidence = answer.answer_confidence ?? answer.confidence;
  if (confidence === undefined) {
    throw new Error(`Laya returned an invalid confidence for "${question.id}".`);
  }

  const probabilities: Record<string, number> = {};
  for (const label of Object.keys(question.criteria)) {
    const probability = answer.probabilities[label];
    if (probability === undefined) {
      throw new Error(`Laya returned an invalid probability for "${question.id}.${label}".`);
    }
    probabilities[label] = probability;
  }

  return { choice: answer.choice, confidence, probabilities };
}

export class LayaClassifier implements ChoiceClassifier {
  private readonly baseUrl: string;
  private readonly apiKey: string | undefined;
  private readonly model: string | undefined;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: LayaClassifierOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.timeoutMs = options.timeoutMs ?? 120_000;
    this.fetchFn = options.fetch ?? globalThis.fetch;
  }

  async decide(state: string, question: ChoiceQuestion): Promise<ChoiceDecision> {
    const body: Record<string, unknown> = {
      state,
      questions: {
        [question.id]: {
          type: 'choice',
          instructions: question.instructions,
          criteria: question.criteria,
        },
      },
    };
    if (this.model !== undefined) {
      body.model = this.model;
    }

    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.apiKey !== undefined) {
      headers.authorization = `Bearer ${this.apiKey}`;
    }

    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}/v1/systemone`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (
        error instanceof Error
        && (error.name === 'TimeoutError' || error.name === 'AbortError')
      ) {
        throw new AppError(
          503,
          `Ticket classification service timed out after ${this.timeoutMs}ms.`,
        );
      }
      throw new AppError(503, 'Ticket classification service is unavailable.');
    }

    if (!response.ok) {
      throw new Error(
        `Laya request failed (${response.status}): ${await readErrorDetail(response)}`,
      );
    }

    return parseDecision(await response.json(), question);
  }
}
