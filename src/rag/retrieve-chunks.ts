import { z } from 'zod';
import type { ChunkReranker, ChunkRetriever, QueryEmbedder, RankedChunk } from './types.js';

const HYBRID_SEARCH_LIMIT = 20;
const RERANK_TOP_K = 5;

const querySchema = z.string().trim().min(1, 'Query must not be empty.');

export interface RetrieveChunksRequest {
  readonly query: string;
}

export class RetrieveChunksUseCase {
  private readonly queryEmbedder: QueryEmbedder;
  private readonly chunkRetriever: ChunkRetriever;
  private readonly chunkReranker: ChunkReranker;

  constructor(
    queryEmbedder: QueryEmbedder,
    chunkRetriever: ChunkRetriever,
    chunkReranker: ChunkReranker,
  ) {
    this.queryEmbedder = queryEmbedder;
    this.chunkRetriever = chunkRetriever;
    this.chunkReranker = chunkReranker;
  }

  async execute(request: RetrieveChunksRequest): Promise<readonly RankedChunk[]> {
    const query = querySchema.parse(request.query);
    const queryVector = await this.queryEmbedder.embed(query);
    const candidates = await this.chunkRetriever.hybridSearch(
      query,
      queryVector,
      HYBRID_SEARCH_LIMIT,
    );
    if (candidates.length === 0) {
      return [];
    }

    return this.chunkReranker.rerank(query, candidates, RERANK_TOP_K);
  }
}
