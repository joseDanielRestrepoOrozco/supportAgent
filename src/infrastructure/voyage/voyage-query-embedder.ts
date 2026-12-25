import type { QueryEmbedder } from '../../domain/rag/index.js';
import { postVoyage, type FetchLike } from './voyage-http.js';

export interface VoyageQueryEmbedderOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly fetchFn?: FetchLike;
}

interface VoyageQueryEmbeddingResponse {
  readonly data?: { readonly data?: { readonly embedding?: unknown }[] }[];
}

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

    const payload = (await response.json()) as VoyageQueryEmbeddingResponse;
    const embedding = payload.data?.[0]?.data?.[0]?.embedding;
    if (!Array.isArray(embedding) || !embedding.every((value) => typeof value === 'number')) {
      throw new Error('Voyage query embedding response is invalid.');
    }

    return embedding;
  }
}
