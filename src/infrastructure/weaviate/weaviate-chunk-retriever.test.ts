import type { WeaviateClient } from '@weaviate/node';
import { describe, expect, it, vi } from 'vitest';
import { WeaviateChunkRetriever } from './weaviate-chunk-retriever.js';

describe('WeaviateChunkRetriever', () => {
  it('runs a hybrid search with the query text, vector, and limit', async () => {
    const hybrid = vi.fn().mockResolvedValueOnce({
      objects: [
        {
          uuid: 'uuid-1',
          properties: {
            sectionId: 'section-1',
            heading: 'Domains',
            level: 1,
            chunkIndex: 0,
            content: 'How to add a domain.',
          },
        },
      ],
    });
    const use = vi.fn().mockReturnValue({ query: { hybrid } });
    const client = { collections: { use } } as unknown as WeaviateClient;
    const retriever = new WeaviateChunkRetriever(client);

    const result = await retriever.hybridSearch('add domain', [0.1, 0.2], 20);

    expect(use).toHaveBeenCalledWith('DocumentChunk');
    expect(hybrid).toHaveBeenCalledWith('add domain', {
      vector: [0.1, 0.2],
      limit: 20,
    });
    expect(result).toEqual([
      {
        id: 'uuid-1',
        sectionId: 'section-1',
        heading: 'Domains',
        level: 1,
        chunkIndex: 0,
        content: 'How to add a domain.',
      },
    ]);
  });
});
