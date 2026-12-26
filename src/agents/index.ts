import { connectToLocal } from '@weaviate/node';
import { loadConfig, loadIngestionConfig, loadWeaviateConfig } from '../core/config.js';
import { ConsoleObservability } from '../core/console-observability.js';
import { RetrieveChunksUseCase } from '../rag/retrieve-chunks.js';
import { VoyageChunkReranker } from '../rag/voyage/voyage-chunk-reranker.js';
import { VoyageQueryEmbedder } from '../rag/voyage/voyage-query-embedder.js';
import WeaviateChunkRetriever from '../rag/weaviate/weaviate-chunk-retriever.js';
import type { SupportDataReader } from '../router/store/support-store.js';
import type { ActionAgent, TextAgent } from '../router/shared/agents.js';
import { createActionAgent } from './action/agent.js';
import { createDiagnosticAgent } from './diagnostic/agent.js';
import { createFaqAgent } from './faq/agent.js';

export interface SupportAgents {
  readonly faq: TextAgent;
  readonly diagnostic: TextAgent;
  readonly action: ActionAgent;
  close(): Promise<void>;
}

export async function createSupportAgents(store: SupportDataReader): Promise<SupportAgents> {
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

    return {
      faq: createFaqAgent({ config, retrieveChunks, observability }),
      diagnostic: createDiagnosticAgent({ config, store, observability }),
      action: createActionAgent({ config, store, observability }),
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
