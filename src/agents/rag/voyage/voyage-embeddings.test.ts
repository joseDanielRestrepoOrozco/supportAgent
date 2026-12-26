import { describe, expect, it, vi } from 'vitest';
import type { FetchLike } from './voyage-http.js';
import { embedDocumentsChunks } from './voyage-embeddings.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const successPayload = {
  data: [
    {
      data: [
        { embedding: [0.1, 0.2], index: 0, text: 'First chunk' },
        { embedding: [0.3, 0.4], index: 1, text: 'Second chunk' },
      ],
      index: 0,
    },
  ],
  model: 'voyage-context-4',
  usage: { total_tokens: 10 },
};

describe('embedDocumentsChunks', () => {
  it('requests auto-chunked contextualized embeddings and returns chunks per document', async () => {
    const fetchMock = vi.fn<FetchLike>().mockResolvedValueOnce(jsonResponse(successPayload));

    const chunks = await embedDocumentsChunks(
      ['Full document content'],
      { apiKey: 'voyage-key', model: 'voyage-context-4' },
      fetchMock,
    );

    expect(chunks).toEqual([
      [
        { index: 0, text: 'First chunk', embedding: [0.1, 0.2] },
        { index: 1, text: 'Second chunk', embedding: [0.3, 0.4] },
      ],
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://api.voyageai.com/v1/contextualizedembeddings', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer voyage-key',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        inputs: ['Full document content'],
        input_type: 'document',
        model: 'voyage-context-4',
        enable_auto_chunking: true,
        chunk_size: 512,
        chunk_overlap: 0,
      }),
    });
  });

  it('maps out-of-order document results by their index', async () => {
    const fetchMock = vi.fn<FetchLike>().mockResolvedValueOnce(
      jsonResponse({
        data: [
          { data: [{ embedding: [0.3], index: 0, text: 'Doc B' }], index: 1 },
          { data: [{ embedding: [0.1], index: 0, text: 'Doc A' }], index: 0 },
        ],
      }),
    );

    const chunks = await embedDocumentsChunks(
      ['A', 'B'],
      { apiKey: 'key', model: 'voyage-context-4' },
      fetchMock,
    );

    expect(chunks[0]?.[0]?.text).toBe('Doc A');
    expect(chunks[1]?.[0]?.text).toBe('Doc B');
  });

  it('throws with the API response when the request fails', async () => {
    const fetchMock = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(new Response('invalid model', { status: 400 }));

    await expect(
      embedDocumentsChunks(['content'], { apiKey: 'key', model: 'bad-model' }, fetchMock),
    ).rejects.toThrow('Voyage request failed (400): invalid model');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries rate-limited requests', async () => {
    const fetchMock = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(
        new Response('rate limited', { status: 429, headers: { 'retry-after': '0' } }),
      )
      .mockResolvedValueOnce(jsonResponse(successPayload));

    const chunks = await embedDocumentsChunks(
      ['content'],
      { apiKey: 'key', model: 'voyage-context-4' },
      fetchMock,
    );

    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
