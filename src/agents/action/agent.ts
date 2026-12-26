import type { AppConfig } from '../../core/config.js';
import { OpenAiLlm } from '../../core/llm/index.js';
import type { Observability } from '../../core/observability.js';
import type { SupportDataReader } from '../../router/store/support-store.js';
import {
  actionProposalSchema,
  type ActionAgent,
  type ActionProposal,
} from '../../router/shared/agents.js';
import ACTION_SYSTEM_PROMPT from './prompt.js';
import createActionTools from './tools.js';

export interface ActionAgentDependencies {
  readonly config: AppConfig;
  readonly store: SupportDataReader;
  readonly observability: Observability;
}

export function parseActionProposal(text: string): ActionProposal {
  const candidate = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new Error('Action agent returned invalid JSON.');
  }
  const result = actionProposalSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error('Action agent returned an invalid action proposal.');
  }
  return result.data;
}

export function createActionAgent({
  config,
  store,
  observability,
}: ActionAgentDependencies): ActionAgent {
  const llm = new OpenAiLlm({
    apiKey: config.apiKey,
    model: config.actionModel,
    maxSteps: config.maxSteps,
    tools: createActionTools(store),
    instructions: ACTION_SYSTEM_PROMPT,
    observationName: 'propose-support-action',
    observability,
  });

  return {
    async propose(input) {
      const result = await llm.run({
        prompt: `Customer ID: ${input.customerId}\nTicket message:\n${input.message}\n\nReturn only the JSON action proposal.`,
      });
      return parseActionProposal(result.text);
    },
  };
}
