export interface AgentToolCall {
  readonly name: string;
  readonly input: unknown;
  readonly output: unknown;
}

export interface AgentStep {
  readonly text: string;
  readonly toolCalls: readonly AgentToolCall[];
}

export interface AgentResult {
  readonly text: string;
  readonly steps: readonly AgentStep[];
}
