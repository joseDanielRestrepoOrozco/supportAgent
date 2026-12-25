import { describe, expect, it, vi } from 'vitest';
import type { FetchLike } from './voyage-http.js';
import { VoyageQueryEmbedder } from './voyage-query-embedder.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('VoyageQueryEmbedder', () => {
  it('embeds the query with input_type query and extracts the vector', async () => {
    const fetchFn = vi.fn<FetchLike>().mockResolvedValueOnce(
      jsonResponse({
        data: [{ data: [{ embedding: [0.1, 0.2, 0.3], index: 0 }], index: 0 }],
      }),
    );
    const embedder = new VoyageQueryEmbedder({
      apiKey: 'voyage-key',
      model: 'voyage-context-4',
      fetchFn,
    });

    await expect(embedder.embed('how do I add a domain?')).resolves.toEqual([0.1, 0.2, 0.3]);
    expect(fetchFn).toHaveBeenCalledWith('https://api.voyageai.com/v1/contextualizedembeddings', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer voyage-key',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        inputs: ['how do I add a domain?'],
        input_type: 'query',
        model: 'voyage-context-4',
      }),
    });
  });

  it('throws when the API fails or the response is invalid', async () => {
    const failingFetch = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(new Response('bad request', { status: 400 }));
    const failingEmbedder = new VoyageQueryEmbedder({
      apiKey: 'key',
      model: 'voyage-context-4',
      fetchFn: failingFetch,
    });

    await expect(failingEmbedder.embed('query')).rejects.toThrow(
      'Voyage request failed (400): bad request',
    );

    const invalidFetch = vi.fn<FetchLike>().mockResolvedValueOnce(jsonResponse({ data: [] }));
    const invalidEmbedder = new VoyageQueryEmbedder({
      apiKey: 'key',
      model: 'voyage-context-4',
      fetchFn: invalidFetch,
    });

    await expect(invalidEmbedder.embed('query')).rejects.toThrow(
      'Voyage query embedding response is invalid.',
    );
  });
});
