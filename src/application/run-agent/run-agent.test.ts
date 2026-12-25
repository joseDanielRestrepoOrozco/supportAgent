import { describe, expect, it, vi } from 'vitest';
import type { AgentResult, AgentRunner } from '../../domain/agent/index.js';
import { RunAgentUseCase } from './run-agent.js';

const result: AgentResult = { text: 'ok', steps: [] };

function createRunner() {
  return vi.fn<AgentRunner['run']>().mockResolvedValue(result);
}

describe('RunAgentUseCase', () => {
  it('trims the prompt and forwards it to the runner', async () => {
    const run = createRunner();
    const useCase = new RunAgentUseCase({ run });

    await expect(useCase.execute({ prompt: '  hello  ' })).resolves.toEqual(result);
    expect(run).toHaveBeenCalledWith({ prompt: 'hello' });
  });

  it('rejects an empty prompt without calling the runner', async () => {
    const run = createRunner();
    const useCase = new RunAgentUseCase({ run });

    await expect(useCase.execute({ prompt: '   ' })).rejects.toThrow('Prompt must not be empty.');
    expect(run).not.toHaveBeenCalled();
  });

  it('forwards trimmed instructions when present', async () => {
    const run = createRunner();
    const useCase = new RunAgentUseCase({ run });

    await useCase.execute({ prompt: 'hello', instructions: '  be brief  ' });

    expect(run).toHaveBeenCalledWith({ prompt: 'hello', instructions: 'be brief' });
  });

  it('omits empty instructions', async () => {
    const run = createRunner();
    const useCase = new RunAgentUseCase({ run });

    await useCase.execute({ prompt: 'hello', instructions: '   ' });

    expect(run).toHaveBeenCalledWith({ prompt: 'hello' });
  });
});
