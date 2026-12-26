import type { AppConfig } from '../../core/config.js';
import { OpenAiLlm } from '../../core/llm/index.js';
import type { Observability } from '../../core/observability.js';
import type { SupportDataReader } from '../../router/store/support-store.js';
import type { TextAgent } from '../../router/shared/agents.js';
import DIAGNOSTIC_SYSTEM_PROMPT from './prompt.js';
import createDiagnosticTools from './tools.js';

export interface DiagnosticAgentDependencies {
  readonly config: AppConfig;
  readonly store: SupportDataReader;
  readonly observability: Observability;
}

export function createDiagnosticAgent({
  config,
  store,
  observability,
}: DiagnosticAgentDependencies): TextAgent {
  const llm = new OpenAiLlm({
    apiKey: config.apiKey,
    model: config.diagnosticModel,
    maxSteps: config.maxSteps,
    tools: createDiagnosticTools(store),
    instructions: DIAGNOSTIC_SYSTEM_PROMPT,
    observationName: 'diagnose-technical-ticket',
    observability,
  });

  return {
    async answer(prompt) {
      const result = await llm.run({ prompt });
      return result.text;
    },
  };
}
