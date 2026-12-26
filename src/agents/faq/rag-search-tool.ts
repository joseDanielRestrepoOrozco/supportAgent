import { z } from 'zod';
import type { LlmTool } from '../../core/llm/index.js';
import type { RetrieveChunksUseCase } from '../../rag/retrieve-chunks.js';
import type { RankedChunk } from '../../rag/types.js';

export interface RagSearchInput {
  readonly query: string;
}

export interface RagSearchOutput {
  readonly chunks: readonly RankedChunk[];
}

const inputSchema = z.object({
  query: z.string({ error: 'query must be a string.' }),
});

export function createRagSearchTool(
  retrieveChunks: Pick<RetrieveChunksUseCase, 'execute'>,
): LlmTool<RagSearchInput, RagSearchOutput> {
  return {
    name: 'search_kb',
    description:
      'Searches the knowledge base and returns the most relevant documentation chunks. Use it whenever the user asks about product features, APIs, setup, or troubleshooting.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Natural-language search query for the knowledge base.',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async execute(input) {
      const { query } = inputSchema.parse(input);
      const chunks = await retrieveChunks.execute({ query });
      return { chunks };
    },
  };
}
