import type { ChunkReranker, RankedChunk, RetrievedChunk } from '../../domain/rag/index.js';
import { postVoyage, type FetchLike } from './voyage-http.js';

export interface VoyageChunkRerankerOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly fetchFn?: FetchLike;
}

interface VoyageRerankItem {
  readonly index?: unknown;
  readonly relevance_score?: unknown;
}

interface VoyageRerankResponse {
  readonly data?: VoyageRerankItem[];
}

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

    const payload = (await response.json()) as VoyageRerankResponse;
    if (!Array.isArray(payload.data)) {
      throw new Error('Voyage rerank response did not include results.');
    }

    return payload.data.slice(0, topK).map((item) => {
      if (typeof item.index !== 'number' || typeof item.relevance_score !== 'number') {
        throw new Error('Voyage rerank response contains an invalid result.');
      }
      const chunk = chunks[item.index];
      if (chunk === undefined) {
        throw new Error('Voyage rerank response contains an out-of-range index.');
      }
      return { ...chunk, relevanceScore: item.relevance_score };
    });
  }
}
