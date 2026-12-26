import type { AppConfig } from '../../core/config.js';
import { OpenAiLlm } from '../../core/llm/index.js';
import type { Observability } from '../../core/observability.js';
import type { RetrieveChunksUseCase } from '../../rag/retrieve-chunks.js';
import type { TextAgent } from '../../router/shared/agents.js';
import FAQ_SYSTEM_PROMPT from './prompt.js';
import createFaqTools from './tools.js';

export interface FaqAgentDependencies {
  readonly config: AppConfig;
  readonly retrieveChunks: Pick<RetrieveChunksUseCase, 'execute'>;
  readonly observability: Observability;
}

export function createFaqAgent({
  config,
  retrieveChunks,
  observability,
}: FaqAgentDependencies): TextAgent {
  const llm = new OpenAiLlm({
    apiKey: config.apiKey,
    model: config.faqModel,
    maxSteps: config.maxSteps,
    tools: createFaqTools(retrieveChunks),
    instructions: FAQ_SYSTEM_PROMPT,
    observationName: 'answer-faq-ticket',
    observability,
  });

  return {
    async answer(prompt) {
      const result = await llm.run({ prompt });
      return result.text;
    },
  };
}
