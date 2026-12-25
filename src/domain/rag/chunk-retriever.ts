import type { RetrievedChunk } from './retrieved-chunk.js';

export interface ChunkRetriever {
  hybridSearch(
    query: string,
    queryVector: readonly number[],
    limit: number,
  ): Promise<RetrievedChunk[]>;
}
