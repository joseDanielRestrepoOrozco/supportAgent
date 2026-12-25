import { connectToLocal } from '@weaviate/node';
import { RetrieveChunksUseCase } from '../../application/retrieve-chunks/retrieve-chunks.js';
import { RunAgentUseCase } from '../../application/run-agent/run-agent.js';
import {
  loadConfig,
  loadIngestionConfig,
  loadWeaviateConfig,
} from '../../infrastructure/config/env.js';
import { ConsoleObservability } from '../../infrastructure/observability/console-observability.js';
import { OpenAiAgentRunner } from '../../infrastructure/openai/openai-agent-runner.js';
import { createCurrentTimeTool } from '../../infrastructure/tools/current-time-tool.js';
import { createRagSearchTool } from '../../infrastructure/tools/rag-search-tool.js';
import { VoyageChunkReranker } from '../../infrastructure/voyage/voyage-chunk-reranker.js';
import { VoyageQueryEmbedder } from '../../infrastructure/voyage/voyage-query-embedder.js';
import { WeaviateChunkRetriever } from '../../infrastructure/weaviate/weaviate-chunk-retriever.js';
import { CliUsageError, parseCliArgs } from './args.js';

const USAGE = `suport-agent

Usage:
  pnpm dev "<prompt>"

Options:
  -h, --help    Show this help message.

Environment:
  OPENAI_API_KEY        OpenAI API key (required)
  OPENAI_MODEL          OpenAI model id (default: gpt-6-luna)
  AGENT_MAX_STEPS       Maximum tool-loop steps (default: 5)
  VOYAGE_API_KEY        Voyage AI API key (required for docs search)
`;

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<number> {
  try {
    const command = parseCliArgs(argv);
    if (command.kind === 'help') {
      process.stdout.write(USAGE);
      return 0;
    }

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
      const runner = new OpenAiAgentRunner({
        apiKey: config.apiKey,
        model: config.model,
        maxSteps: config.maxSteps,
        tools: [createCurrentTimeTool(), createRagSearchTool(retrieveChunks)],
        observability,
      });
      const useCase = new RunAgentUseCase(runner);

      const result = await useCase.execute({ prompt: command.prompt });
      process.stdout.write(`${result.text}\n`);
      return 0;
    } finally {
      observability.flush();
      await weaviateClient.close();
    }
  } catch (error) {
    if (error instanceof CliUsageError) {
      process.stderr.write(`Error: ${error.message}\n\n${USAGE}`);
      return 1;
    }

    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Error: ${message}\n`);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await main();
}
