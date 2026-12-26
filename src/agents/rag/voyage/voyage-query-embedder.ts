import { z } from 'zod';
import type { QueryEmbedder } from '../types.js';
import { postVoyage, type FetchLike } from './voyage-http.js';

export interface VoyageQueryEmbedderOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly fetchFn?: FetchLike;
}

const responseSchema = z.object({
  data: z.array(
    z.object({
      data: z.array(z.object({ embedding: z.array(z.number()) })),
    }),
  ),
});

export class VoyageQueryEmbedder implements QueryEmbedder {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetchFn: FetchLike;

  constructor(options: VoyageQueryEmbedderOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async embed(query: string): Promise<number[]> {
    const response = await postVoyage(
      '/contextualizedembeddings',
      {
        inputs: [query],
        input_type: 'query',
        model: this.model,
      },
      this.apiKey,
      this.fetchFn,
    );

    const parsed = responseSchema.safeParse(await response.json());
    const embedding = parsed.success ? parsed.data.data[0]?.data[0]?.embedding : undefined;
    if (embedding === undefined) {
      throw new Error('Voyage query embedding response is invalid.');
    }

    return embedding;
  }
}
