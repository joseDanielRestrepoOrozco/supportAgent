import type { LlmTool } from '../../core/llm/index.js';
import type { RetrieveChunksUseCase } from '../../rag/retrieve-chunks.js';
import { createRagSearchTool } from '../../rag/tools/rag-search-tool.js';

export default function createFaqTools(
  retrieveChunks: Pick<RetrieveChunksUseCase, 'execute'>,
): readonly LlmTool[] {
  return [createRagSearchTool(retrieveChunks)];
}
