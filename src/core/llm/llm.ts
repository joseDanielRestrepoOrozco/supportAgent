export type JsonSchema = Record<string, unknown>;

export interface LlmRequest {
  readonly prompt: string;
  readonly instructions?: string;
}

export interface LlmToolCall {
  readonly name: string;
  readonly input: unknown;
  readonly output: unknown;
}

export interface LlmStep {
  readonly text: string;
  readonly toolCalls: readonly LlmToolCall[];
}

export interface LlmResult {
  readonly text: string;
  readonly steps: readonly LlmStep[];
}

export interface LlmTool<TInput = unknown, TOutput = unknown> {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  execute(input: TInput): Promise<TOutput> | TOutput;
}

export interface Llm {
  run(request: LlmRequest): Promise<LlmResult>;
}
