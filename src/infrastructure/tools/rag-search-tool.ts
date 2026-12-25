import type { RetrieveChunksUseCase } from '../../application/retrieve-chunks/retrieve-chunks.js';
import type { AgentTool } from '../../domain/agent/index.js';
import type { RankedChunk } from '../../domain/rag/index.js';

export interface RagSearchInput {
  readonly query: string;
}

export interface RagSearchOutput {
  readonly chunks: readonly RankedChunk[];
}

export function createRagSearchTool(
  retrieveChunks: Pick<RetrieveChunksUseCase, 'execute'>,
): AgentTool<RagSearchInput, RagSearchOutput> {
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
      if (typeof input.query !== 'string') {
        throw new Error('query must be a string.');
      }

      const chunks = await retrieveChunks.execute({ query: input.query });
      return { chunks };
    },
  };
}
