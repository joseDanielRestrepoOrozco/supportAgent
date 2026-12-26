import type { ChoiceClassifier, ChoiceDecision, ChoiceQuestion } from './classifier.js';

export interface LayaClassifierOptions {
  readonly baseUrl: string;
  readonly apiKey?: string;
  readonly model?: string;
  readonly timeoutMs?: number;
  readonly fetch?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body)) {
      if (typeof body.detail === 'string') {
        return body.detail;
      }
      if (isRecord(body.error) && typeof body.error.message === 'string') {
        return body.error.message;
      }
    }
  } catch {
    // Non-JSON error bodies fall back to the status line.
  }
  return response.statusText || 'request failed';
}

function parseDecision(payload: unknown, question: ChoiceQuestion): ChoiceDecision {
  if (!isRecord(payload) || !isRecord(payload.answers)) {
    throw new Error('Laya response is missing an answers object.');
  }

  const answer = payload.answers[question.id];
  if (!isRecord(answer)) {
    throw new Error(`Laya response is missing the answer for "${question.id}".`);
  }

  const { choice, probabilities } = answer;
  if (typeof choice !== 'string' || !(choice in question.criteria)) {
    throw new Error(`Laya returned an unexpected choice for "${question.id}".`);
  }
  if (!isRecord(probabilities)) {
    throw new Error(`Laya response is missing probabilities for "${question.id}".`);
  }

  const normalized: Record<string, number> = {};
  for (const label of Object.keys(question.criteria)) {
    const probability = probabilities[label];
    if (
      typeof probability !== 'number'
      || !Number.isFinite(probability)
      || probability < 0
      || probability > 1
    ) {
      throw new Error(`Laya returned an invalid probability for "${question.id}.${label}".`);
    }
    normalized[label] = probability;
  }

  const confidence = answer.answer_confidence ?? answer.confidence;
  if (
    typeof confidence !== 'number'
    || !Number.isFinite(confidence)
    || confidence < 0
    || confidence > 1
  ) {
    throw new Error(`Laya returned an invalid confidence for "${question.id}".`);
  }

  return { choice, confidence, probabilities: normalized };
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

    const response = await this.fetchFn(`${this.baseUrl}/v1/systemone`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      throw new Error(
        `Laya request failed (${response.status}): ${await readErrorDetail(response)}`,
      );
    }

    const payload: unknown = await response.json();
    return parseDecision(payload, question);
  }
}
