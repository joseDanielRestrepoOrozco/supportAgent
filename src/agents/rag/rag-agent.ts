import { connectToLocal } from '@weaviate/node';
import { loadConfig, loadIngestionConfig, loadWeaviateConfig } from '../../core/config.js';
import { ConsoleObservability } from '../../core/console-observability.js';
import { OpenAiLlm } from '../../core/llm/index.js';
import { RetrieveChunksUseCase } from './retrieve-chunks.js';
import { createCurrentTimeTool } from './tools/current-time-tool.js';
import { createRagSearchTool } from './tools/rag-search-tool.js';
import { VoyageChunkReranker } from './voyage/voyage-chunk-reranker.js';
import { VoyageQueryEmbedder } from './voyage/voyage-query-embedder.js';
import { WeaviateChunkRetriever } from './weaviate/weaviate-chunk-retriever.js';

export interface RagAgent {
  answer(prompt: string): Promise<string>;
  close(): Promise<void>;
}

export async function createRagAgent(): Promise<RagAgent> {
  const config = loadConfig();
  const ingestionConfig = loadIngestionConfig();
  const observability = new ConsoleObservability();
  const weaviateClient = await connectToLocal(loadWeaviateConfig());

  try {
    const retrieveChunks = new RetrieveChunksUseCase(
      new VoyageQueryEmbedder({
        apiKey: ingestionConfig.apiKey,
        model: ingestionConfig.embeddingModel,
      }),
      new WeaviateChunkRetriever(weaviateClient),
      new VoyageChunkReranker({
        apiKey: ingestionConfig.apiKey,
        model: ingestionConfig.rerankModel,
      }),
    );
    const llm = new OpenAiLlm({
      apiKey: config.apiKey,
      model: config.model,
      maxSteps: config.maxSteps,
      tools: [createCurrentTimeTool(), createRagSearchTool(retrieveChunks)],
      observability,
    });

    return {
      async answer(prompt) {
        const result = await llm.run({ prompt });
        return result.text;
      },
      async close() {
        observability.flush();
        await weaviateClient.close();
      },
    };
  } catch (error) {
    observability.flush();
    await weaviateClient.close();
    throw error;
  }
}
