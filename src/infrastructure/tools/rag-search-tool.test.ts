import { describe, expect, it, vi } from 'vitest';
import type { RankedChunk } from '../../domain/rag/index.js';
import { createRagSearchTool } from './rag-search-tool.js';

const chunk: RankedChunk = {
  id: 'chunk-1',
  sectionId: 'section-1',
  heading: 'Domains',
  level: 1,
  chunkIndex: 0,
  content: 'How to add a domain.',
  relevanceScore: 0.9,
};

describe('createRagSearchTool', () => {
  it('delegates the query to the retrieve chunks use case', async () => {
    const execute = vi.fn().mockResolvedValueOnce([chunk]);
    const tool = createRagSearchTool({ execute });

    await expect(tool.execute({ query: 'add domain' })).resolves.toEqual({ chunks: [chunk] });
    expect(execute).toHaveBeenCalledWith({ query: 'add domain' });
    expect(tool.inputSchema).toMatchObject({
      properties: { query: { type: 'string' } },
      required: ['query'],
    });
  });

  it('rejects a non-string query', async () => {
    const execute = vi.fn();
    const tool = createRagSearchTool({ execute });

    await expect(tool.execute({ query: 42 } as unknown as { query: string })).rejects.toThrow(
      'query must be a string.',
    );
    expect(execute).not.toHaveBeenCalled();
  });
});
