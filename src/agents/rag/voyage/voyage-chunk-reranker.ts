import { z } from 'zod';
import type { ChunkReranker, RankedChunk, RetrievedChunk } from '../types.js';
import { postVoyage, type FetchLike } from './voyage-http.js';

export interface VoyageChunkRerankerOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly fetchFn?: FetchLike;
}

const responseSchema = z.object({
  data: z.array(
    z.object({
      index: z.number(),
      relevance_score: z.number(),
    }),
  ),
});

export class VoyageChunkReranker implements ChunkReranker {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetchFn: FetchLike;

  constructor(options: VoyageChunkRerankerOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async rerank(
    query: string,
    chunks: readonly RetrievedChunk[],
    topK: number,
  ): Promise<RankedChunk[]> {
    if (chunks.length === 0) {
      return [];
    }

    const response = await postVoyage(
      '/rerank',
      {
        query,
        documents: chunks.map((chunk) => chunk.content),
        model: this.model,
        top_k: topK,
        return_documents: false,
      },
      this.apiKey,
      this.fetchFn,
    );

    const parsed = responseSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw new Error('Voyage rerank response contains an invalid result.');
    }

    return parsed.data.data.slice(0, topK).map((item) => {
      const chunk = chunks[item.index];
      if (chunk === undefined) {
        throw new Error('Voyage rerank response contains an out-of-range index.');
      }
      return { ...chunk, relevanceScore: item.relevance_score };
    });
  }
}
