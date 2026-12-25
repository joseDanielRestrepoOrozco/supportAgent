import { describe, expect, it, vi } from 'vitest';
import type {
  ChunkReranker,
  ChunkRetriever,
  QueryEmbedder,
  RankedChunk,
  RetrievedChunk,
} from '../../domain/rag/index.js';
import { RetrieveChunksUseCase } from './retrieve-chunks.js';

const chunk: RetrievedChunk = {
  id: 'chunk-1',
  sectionId: 'section-1',
  heading: 'Domains',
  level: 1,
  chunkIndex: 0,
  content: 'How to add a domain.',
};

const rankedChunk: RankedChunk = { ...chunk, relevanceScore: 0.9 };

function createDeps() {
  const embed = vi.fn<QueryEmbedder['embed']>().mockResolvedValue([0.1, 0.2]);
  const hybridSearch = vi.fn<ChunkRetriever['hybridSearch']>().mockResolvedValue([chunk]);
  const rerank = vi.fn<ChunkReranker['rerank']>().mockResolvedValue([rankedChunk]);
  const useCase = new RetrieveChunksUseCase({ embed }, { hybridSearch }, { rerank });
  return { embed, hybridSearch, rerank, useCase };
}

describe('RetrieveChunksUseCase', () => {
  it('embeds, hybrid-searches 20 chunks and reranks to the top 5 in order', async () => {
    const { embed, hybridSearch, rerank, useCase } = createDeps();

    const result = await useCase.execute({ query: '  how do I add a domain?  ' });

    expect(result).toEqual([rankedChunk]);
    expect(embed).toHaveBeenCalledWith('how do I add a domain?');
    expect(hybridSearch).toHaveBeenCalledWith('how do I add a domain?', [0.1, 0.2], 20);
    expect(rerank).toHaveBeenCalledWith('how do I add a domain?', [chunk], 5);
    expect(embed.mock.invocationCallOrder[0]).toBeLessThan(
      hybridSearch.mock.invocationCallOrder[0] ?? 0,
    );
    expect(hybridSearch.mock.invocationCallOrder[0]).toBeLessThan(
      rerank.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('rejects an empty query without calling any service', async () => {
    const { embed, hybridSearch, rerank, useCase } = createDeps();

    await expect(useCase.execute({ query: '   ' })).rejects.toThrow('Query must not be empty.');
    expect(embed).not.toHaveBeenCalled();
    expect(hybridSearch).not.toHaveBeenCalled();
    expect(rerank).not.toHaveBeenCalled();
  });

  it('skips reranking when hybrid search returns no chunks', async () => {
    const { hybridSearch, rerank, useCase } = createDeps();
    hybridSearch.mockResolvedValueOnce([]);

    await expect(useCase.execute({ query: 'unknown' })).resolves.toEqual([]);
    expect(rerank).not.toHaveBeenCalled();
  });
});
