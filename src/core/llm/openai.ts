import OpenAI from 'openai';
import { toResponseInputItems } from 'openai/lib/responses/ResponseInputItems';
import { observeOpenAI } from '@langfuse/openai';
import { startActiveObservation } from '@langfuse/tracing';
import type { LlmRequest, LlmResult, Llm, LlmStep, LlmTool, LlmToolCall } from './llm.js';
import {
  NOOP_OBSERVABILITY,
  type Observability,
  type Span,
  type TokenUsage,
} from '../observability.js';

export const DEFAULT_INSTRUCTIONS =
  'You are a helpful support agent. Use the available tools when they are needed to answer accurately, and keep the final answer concise.';
export const DEFAULT_MAX_STEPS = 5;

export interface OpenAiResponsesClient {
  responses: {
    create(
      body: OpenAI.Responses.ResponseCreateParamsNonStreaming,
    ): Promise<OpenAI.Responses.Response>;
  };
}

export interface OpenAiLlmOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly tools?: readonly LlmTool[];
  readonly maxSteps?: number;
  readonly instructions?: string;
  readonly observationName?: string;
  readonly generationName?: string;
  readonly client?: OpenAiResponsesClient;
  readonly observability?: Observability;
}

function parseToolArguments(toolName: string, rawArguments: string): unknown {
  try {
    return JSON.parse(rawArguments) as unknown;
  } catch {
    throw new Error(`Tool "${toolName}" received invalid JSON arguments.`);
  }
}

function serializeToolOutput(output: unknown): string {
  if (typeof output === 'string') {
    return output;
  }

  const serialized = JSON.stringify(output ?? null);
  return serialized ?? String(output);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toTokenUsage(
  usage:
    | {
        readonly input_tokens: number;
        readonly output_tokens: number;
        readonly total_tokens: number;
      }
    | undefined,
): TokenUsage | undefined {
  if (usage === undefined) {
    return undefined;
  }
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    totalTokens: usage.total_tokens,
  };
}

export class OpenAiLlm implements Llm {
  private readonly client: OpenAiResponsesClient;
  private readonly model: string;
  private readonly tools: OpenAI.Responses.Tool[];
  private readonly toolRegistry: ReadonlyMap<string, LlmTool>;
  private readonly maxSteps: number;
  private readonly instructions: string;
  private readonly observationName: string;
  private readonly observability: Observability;

  constructor(options: OpenAiLlmOptions) {
    this.client =
      options.client
      ?? observeOpenAI(new OpenAI({ apiKey: options.apiKey }), {
        generationName: options.generationName ?? 'generate-response',
      });
    this.model = options.model;
    this.observationName = options.observationName ?? 'support-agent';
    this.toolRegistry = new Map(
      (options.tools ?? []).map((agentTool) => [agentTool.name, agentTool]),
    );
    this.tools = (options.tools ?? []).map((agentTool) => ({
      type: 'function',
      name: agentTool.name,
      description: agentTool.description,
      parameters: agentTool.inputSchema,
      strict: false,
    }));
    this.maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
    this.instructions = options.instructions ?? DEFAULT_INSTRUCTIONS;
    this.observability = options.observability ?? NOOP_OBSERVABILITY;
  }

  async run(request: LlmRequest): Promise<LlmResult> {
    return startActiveObservation(
      this.observationName,
      async (observation) => {
        observation.update({
          input: { prompt: request.prompt },
          metadata: { model: this.model, maxSteps: this.maxSteps },
        });
        const result = await this.execute(request);
        observation.update({
          output: result.text,
          metadata: { steps: result.steps.length },
        });
        return result;
      },
      { asType: 'agent' },
    );
  }

  private async execute(request: LlmRequest): Promise<LlmResult> {
    const runSpan = this.observability.startSpan('agent.run', { input: request });
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalTokens = 0;
    let hasTokenUsage = false;

    try {
      const instructions = request.instructions ?? this.instructions;
      const input: OpenAI.Responses.ResponseInput = [{ role: 'user', content: request.prompt }];
      const steps: LlmStep[] = [];

      for (let stepNumber = 0; stepNumber < this.maxSteps; stepNumber += 1) {
        const modelSpan = this.observability.startSpan('model.call', {
          parent: runSpan,
          input: { model: this.model, instructions, input: [...input] },
          attributes: { step: stepNumber + 1, model: this.model },
        });

        let response: OpenAI.Responses.Response;
        try {
          response = await this.client.responses.create({
            model: this.model,
            instructions,
            input,
            tools: this.tools,
            store: false,
          });
        } catch (error) {
          modelSpan.end({ status: 'error', error: errorMessage(error) });
          throw error;
        }

        if (response.status !== 'completed') {
          const error = new Error(`OpenAI response did not complete (status: ${response.status}).`);
          modelSpan.end({ status: 'error', error: error.message });
          throw error;
        }

        const tokens = toTokenUsage(response.usage);
        if (tokens !== undefined) {
          hasTokenUsage = true;
          totalInputTokens += tokens.inputTokens;
          totalOutputTokens += tokens.outputTokens;
          totalTokens += tokens.totalTokens;
        }
        modelSpan.end({
          output: {
            status: response.status,
            outputText: response.output_text,
            output: response.output,
          },
          ...(tokens === undefined ? {} : { tokens }),
        });

        input.push(...toResponseInputItems(response.output));

        const toolCalls = await this.executeToolCalls(
          response.output,
          input,
          stepNumber + 1,
          modelSpan,
        );
        const text = response.output_text;
        steps.push({ text, toolCalls });

        if (toolCalls.length === 0) {
          const result: LlmResult = { text, steps };
          runSpan.end({
            output: result,
            ...(hasTokenUsage
              ? {
                  tokens: {
                    inputTokens: totalInputTokens,
                    outputTokens: totalOutputTokens,
                    totalTokens,
                  },
                }
              : {}),
          });
          return result;
        }
      }

      throw new Error(
        `Agent exceeded the maximum of ${this.maxSteps} steps without reaching a final answer.`,
      );
    } catch (error) {
      runSpan.end({
        status: 'error',
        error: errorMessage(error),
        ...(hasTokenUsage
          ? {
              tokens: {
                inputTokens: totalInputTokens,
                outputTokens: totalOutputTokens,
                totalTokens,
              },
            }
          : {}),
      });
      throw error;
    }
  }

  private async executeToolCalls(
    output: readonly OpenAI.Responses.ResponseOutputItem[],
    input: OpenAI.Responses.ResponseInput,
    stepNumber: number,
    parentSpan: Span,
  ): Promise<LlmToolCall[]> {
    const toolCalls: LlmToolCall[] = [];

    for (const item of output) {
      if (item.type === 'function_call') {
        const agentTool = this.toolRegistry.get(item.name);
        if (!agentTool) {
          throw new Error(`Unknown tool "${item.name}".`);
        }

        const toolInput = parseToolArguments(item.name, item.arguments);
        const toolSpan = this.observability.startSpan('tool.call', {
          parent: parentSpan,
          input: toolInput,
          attributes: { step: stepNumber, tool: agentTool.name },
        });

        let toolOutput: unknown;
        try {
          toolOutput = await startActiveObservation(
            agentTool.name,
            async (observation) => {
              observation.update({
                input: toolInput,
                metadata: { step: stepNumber },
              });
              const toolResult = await agentTool.execute(toolInput);
              observation.update({ output: toolResult });
              return toolResult;
            },
            { asType: 'tool' },
          );
        } catch (error) {
          toolSpan.end({ status: 'error', error: errorMessage(error) });
          throw error;
        }
        toolSpan.end({ output: toolOutput });

        input.push({
          type: 'function_call_output',
          call_id: item.call_id,
          output: serializeToolOutput(toolOutput),
        });
        toolCalls.push({ name: item.name, input: toolInput, output: toolOutput });
      }
    }

    return toolCalls;
  }
}
