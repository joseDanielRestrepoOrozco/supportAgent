import { describe, expect, it, vi } from 'vitest';
import type { OpenAI } from 'openai';
import type { AgentRequest, AgentTool } from '../../domain/agent/index.js';
import type {
  Observability,
  SpanOutcome,
  StartSpanOptions,
} from '../../domain/observability/index.js';
import {
  DEFAULT_INSTRUCTIONS,
  OpenAiAgentRunner,
  type OpenAiResponsesClient,
} from './openai-agent-runner.js';

function responseWith(
  output: OpenAI.Responses.ResponseOutputItem[],
  outputText: string,
  usage?: { input_tokens: number; output_tokens: number; total_tokens: number },
): OpenAI.Responses.Response {
  return {
    status: 'completed',
    output,
    output_text: outputText,
    ...(usage === undefined ? {} : { usage }),
  } as OpenAI.Responses.Response;
}

const echoTool: AgentTool<{ text: string }, { echoed: string }> = {
  name: 'echo',
  description: 'Echoes the provided text.',
  inputSchema: {
    type: 'object',
    properties: { text: { type: 'string' } },
    required: ['text'],
    additionalProperties: false,
  },
  execute: ({ text }) => ({ echoed: text }),
};

const callItem: OpenAI.Responses.ResponseFunctionToolCall = {
  type: 'function_call',
  call_id: 'call_1',
  name: 'echo',
  arguments: JSON.stringify({ text: 'hi' }),
};

interface RecordedSpan {
  readonly name: string;
  readonly options: StartSpanOptions | undefined;
  readonly outcomes: SpanOutcome[];
}

function createRecorder(): {
  readonly observability: Observability;
  readonly spans: RecordedSpan[];
} {
  const spans: RecordedSpan[] = [];
  return {
    spans,
    observability: {
      startSpan(name, options) {
        const span: RecordedSpan = { name, options, outcomes: [] };
        spans.push(span);
        return {
          end(outcome = {}) {
            span.outcomes.push(outcome);
          },
        };
      },
      flush() {},
    },
  };
}

function createRunner(
  create: OpenAiResponsesClient['responses']['create'],
  maxSteps?: number,
  observability?: Observability,
  tools: readonly AgentTool[] = [echoTool],
) {
  return new OpenAiAgentRunner({
    apiKey: 'test-key',
    model: 'gpt-6.3-astra',
    tools,
    ...(maxSteps === undefined ? {} : { maxSteps }),
    ...(observability === undefined ? {} : { observability }),
    client: { responses: { create } },
  });
}

describe('OpenAiAgentRunner', () => {
  it('returns the final text and sends the configured request', async () => {
    const create = vi.fn<OpenAiResponsesClient['responses']['create']>();
    create.mockResolvedValueOnce(responseWith([], 'Hello!'));
    const runner = createRunner(create);

    const result = await runner.run({ prompt: 'hi' });

    expect(result).toEqual({ text: 'Hello!', steps: [{ text: 'Hello!', toolCalls: [] }] });
    expect(create).toHaveBeenCalledWith({
      model: 'gpt-6.3-astra',
      instructions: DEFAULT_INSTRUCTIONS,
      input: [{ role: 'user', content: 'hi' }],
      tools: [
        {
          type: 'function',
          name: 'echo',
          description: 'Echoes the provided text.',
          parameters: echoTool.inputSchema,
          strict: false,
        },
      ],
      store: false,
    });
  });

  it('executes tool calls and sends their outputs back to the model', async () => {
    const create = vi.fn<OpenAiResponsesClient['responses']['create']>();
    create
      .mockResolvedValueOnce(responseWith([callItem], ''))
      .mockResolvedValueOnce(responseWith([], 'Echo: hi'));
    const runner = createRunner(create);

    const result = await runner.run({ prompt: 'hi' });

    expect(result).toEqual({
      text: 'Echo: hi',
      steps: [
        {
          text: '',
          toolCalls: [{ name: 'echo', input: { text: 'hi' }, output: { echoed: 'hi' } }],
        },
        { text: 'Echo: hi', toolCalls: [] },
      ],
    });

    const secondRequest = create.mock.calls[1]?.[0];
    expect(secondRequest?.input).toEqual(
      expect.arrayContaining([
        { role: 'user', content: 'hi' },
        expect.objectContaining({ type: 'function_call', call_id: 'call_1', name: 'echo' }),
        { type: 'function_call_output', call_id: 'call_1', output: '{"echoed":"hi"}' },
      ]),
    );
  });

  it('forwards request instructions when present', async () => {
    const create = vi.fn<OpenAiResponsesClient['responses']['create']>();
    create.mockResolvedValueOnce(responseWith([], 'Done'));
    const runner = createRunner(create);

    const request: AgentRequest = { prompt: 'hi', instructions: 'Be brief.' };
    await runner.run(request);

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ instructions: 'Be brief.' }));
  });

  it('throws when the step limit is reached without a final answer', async () => {
    const create = vi.fn<OpenAiResponsesClient['responses']['create']>();
    create.mockResolvedValue(responseWith([callItem], ''));
    const runner = createRunner(create, 1);

    await expect(runner.run({ prompt: 'hi' })).rejects.toThrow('maximum of 1 steps');
  });

  it('throws when the model calls an unknown tool', async () => {
    const create = vi.fn<OpenAiResponsesClient['responses']['create']>();
    create.mockResolvedValueOnce(responseWith([{ ...callItem, name: 'missing' }], ''));
    const runner = createRunner(create);

    await expect(runner.run({ prompt: 'hi' })).rejects.toThrow('Unknown tool "missing"');
  });

  it('records model and tool spans with tokens, input/output, arguments, results and status', async () => {
    const create = vi.fn<OpenAiResponsesClient['responses']['create']>();
    create
      .mockResolvedValueOnce(
        responseWith([callItem], '', { input_tokens: 10, output_tokens: 5, total_tokens: 15 }),
      )
      .mockResolvedValueOnce(
        responseWith([], 'Echo: hi', { input_tokens: 20, output_tokens: 4, total_tokens: 24 }),
      );
    const { observability, spans } = createRecorder();
    const runner = createRunner(create, undefined, observability);

    await runner.run({ prompt: 'hi' });

    expect(spans.map(({ name }) => name)).toEqual([
      'agent.run',
      'model.call',
      'tool.call',
      'model.call',
    ]);
    expect(spans[0]?.options?.input).toEqual({ prompt: 'hi' });
    expect(spans[0]?.outcomes[0]).toMatchObject({
      tokens: { inputTokens: 30, outputTokens: 9, totalTokens: 39 },
    });
    expect(spans[1]?.options).toMatchObject({
      attributes: { step: 1, model: 'gpt-6.3-astra' },
    });
    expect(spans[1]?.outcomes[0]).toMatchObject({
      output: { outputText: '' },
      tokens: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
    expect(spans[2]?.options).toMatchObject({
      input: { text: 'hi' },
      attributes: { step: 1, tool: 'echo' },
    });
    expect(spans[2]?.outcomes[0]).toEqual({ output: { echoed: 'hi' } });
    expect(spans[3]?.outcomes[0]).toMatchObject({
      output: { outputText: 'Echo: hi' },
      tokens: { inputTokens: 20, outputTokens: 4, totalTokens: 24 },
    });
  });

  it('marks tool and run spans as failed when a tool throws', async () => {
    const failingTool: AgentTool<{ text: string }, never> = {
      ...echoTool,
      execute() {
        throw new Error('tool boom');
      },
    };
    const create = vi.fn<OpenAiResponsesClient['responses']['create']>();
    create.mockResolvedValueOnce(responseWith([callItem], ''));
    const { observability, spans } = createRecorder();
    const runner = createRunner(create, undefined, observability, [failingTool]);

    await expect(runner.run({ prompt: 'hi' })).rejects.toThrow('tool boom');

    const toolSpan = spans.find(({ name }) => name === 'tool.call');
    expect(toolSpan?.outcomes[0]).toEqual({ status: 'error', error: 'tool boom' });
    expect(spans[0]?.outcomes[0]).toMatchObject({ status: 'error', error: 'tool boom' });
  });
});
