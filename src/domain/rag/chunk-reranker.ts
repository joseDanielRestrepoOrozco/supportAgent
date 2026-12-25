import type { RankedChunk, RetrievedChunk } from './retrieved-chunk.js';

export interface ChunkReranker {
  rerank(query: string, chunks: readonly RetrievedChunk[], topK: number): Promise<RankedChunk[]>;
}
