import type { AgentRequest, AgentResult, AgentRunner } from '../../domain/agent/index.js';

export class EmptyPromptError extends Error {
  constructor() {
    super('Prompt must not be empty.');
    this.name = 'EmptyPromptError';
  }
}

export class RunAgentUseCase {
  private readonly runner: AgentRunner;

  constructor(runner: AgentRunner) {
    this.runner = runner;
  }

  async execute(request: AgentRequest): Promise<AgentResult> {
    const prompt = request.prompt.trim();
    if (prompt.length === 0) {
      throw new EmptyPromptError();
    }

    const instructions = request.instructions?.trim();
    if (instructions !== undefined && instructions.length > 0) {
      return this.runner.run({ prompt, instructions });
    }

    return this.runner.run({ prompt });
  }
}
