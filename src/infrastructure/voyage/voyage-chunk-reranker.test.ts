import { describe, expect, it, vi } from 'vitest';
import type { RetrievedChunk } from '../../domain/rag/index.js';
import type { FetchLike } from './voyage-http.js';
import { VoyageChunkReranker } from './voyage-chunk-reranker.js';

function chunk(id: string, content: string): RetrievedChunk {
  return {
    id,
    sectionId: `section-${id}`,
    heading: id,
    level: 1,
    chunkIndex: 0,
    content,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('VoyageChunkReranker', () => {
  it('sends chunks as documents and maps reranked indices back to chunks', async () => {
    const fetchFn = vi.fn<FetchLike>().mockResolvedValueOnce(
      jsonResponse({
        data: [
          { index: 2, relevance_score: 0.95 },
          { index: 0, relevance_score: 0.5 },
        ],
      }),
    );
    const reranker = new VoyageChunkReranker({
      apiKey: 'voyage-key',
      model: 'rerank-3',
      fetchFn,
    });
    const chunks = [chunk('a', 'Alpha'), chunk('b', 'Beta'), chunk('c', 'Gamma')];

    const result = await reranker.rerank('query', chunks, 2);

    expect(result).toEqual([
      { ...chunk('c', 'Gamma'), relevanceScore: 0.95 },
      { ...chunk('a', 'Alpha'), relevanceScore: 0.5 },
    ]);
    expect(fetchFn).toHaveBeenCalledWith('https://api.voyageai.com/v1/rerank', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer voyage-key',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        query: 'query',
        documents: ['Alpha', 'Beta', 'Gamma'],
        model: 'rerank-3',
        top_k: 2,
        return_documents: false,
      }),
    });
  });

  it('throws when the API fails or an index is out of range', async () => {
    const failingFetch = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(new Response('bad request', { status: 400 }));
    const failingReranker = new VoyageChunkReranker({
      apiKey: 'key',
      model: 'rerank-3',
      fetchFn: failingFetch,
    });

    await expect(failingReranker.rerank('q', [chunk('a', 'A')], 1)).rejects.toThrow(
      'Voyage request failed (400): bad request',
    );

    const invalidFetch = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(jsonResponse({ data: [{ index: 5, relevance_score: 0.9 }] }));
    const invalidReranker = new VoyageChunkReranker({
      apiKey: 'key',
      model: 'rerank-3',
      fetchFn: invalidFetch,
    });

    await expect(invalidReranker.rerank('q', [chunk('a', 'A')], 1)).rejects.toThrow(
      'Voyage rerank response contains an out-of-range index.',
    );
  });

  it('returns no chunks without calling the API for an empty candidate list', async () => {
    const fetchFn = vi.fn<FetchLike>();
    const reranker = new VoyageChunkReranker({
      apiKey: 'key',
      model: 'rerank-3',
      fetchFn,
    });

    await expect(reranker.rerank('q', [], 5)).resolves.toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
