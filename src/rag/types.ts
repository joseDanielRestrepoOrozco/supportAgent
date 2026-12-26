export interface RetrievedChunk {
  readonly id: string;
  readonly sectionId: string;
  readonly heading: string;
  readonly level: number;
  readonly chunkIndex: number;
  readonly content: string;
}

export interface RankedChunk extends RetrievedChunk {
  readonly relevanceScore: number;
}

export interface QueryEmbedder {
  embed(query: string): Promise<number[]>;
}

export interface ChunkRetriever {
  hybridSearch(
    query: string,
    queryVector: readonly number[],
    limit: number,
  ): Promise<RetrievedChunk[]>;
}

export interface ChunkReranker {
  rerank(query: string, chunks: readonly RetrievedChunk[], topK: number): Promise<RankedChunk[]>;
}
