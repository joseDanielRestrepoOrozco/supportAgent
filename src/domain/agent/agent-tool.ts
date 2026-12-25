export type JsonSchema = Record<string, unknown>;

export interface AgentTool<TInput = unknown, TOutput = unknown> {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  execute(input: TInput): Promise<TOutput> | TOutput;
}
