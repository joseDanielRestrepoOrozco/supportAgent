import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConsoleObservability } from './console-observability.js';

describe('ConsoleObservability', () => {
  it('writes correlated trace events, saves the trace per traceId and emits metrics', () => {
    const tracesDir = mkdtempSync(join(tmpdir(), 'suport-agent-traces-'));
    try {
      const lines: string[] = [];
      const observability = new ConsoleObservability({
        write: (line) => {
          lines.push(line);
        },
        tracesDir,
      });

      const run = observability.startSpan('agent.run', { input: { prompt: 'hi' } });
      const model = observability.startSpan('model.call', {
        parent: run,
        input: { model: 'gpt-6-luna' },
        attributes: { step: 1 },
      });
      model.end({
        output: { text: 'hello' },
        tokens: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      });
      const tool = observability.startSpan('tool.call', {
        parent: run,
        input: { query: 'add domain' },
        attributes: { tool: 'search_kb' },
      });
      tool.end({ status: 'error', error: 'boom' });
      run.end({ output: { text: 'hello' } });
      observability.flush();

      const events = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(events).toHaveLength(8);

      const starts = events.filter((event) => event.event === 'span.start');
      const ends = events.filter((event) => event.event === 'span.end');
      const traceIds = new Set(starts.map((event) => event.traceId));
      expect(traceIds.size).toBe(1);
      const traceId = starts[0]?.traceId;
      expect(typeof traceId).toBe('string');

      const runId = starts[0]?.spanId;
      expect(starts[1]?.parentSpanId).toBe(runId);
      expect(starts[2]?.parentSpanId).toBe(runId);
      expect(starts[1]).toMatchObject({
        name: 'model.call',
        input: { model: 'gpt-6-luna' },
        attributes: { step: 1 },
      });
      expect(ends[0]).toMatchObject({
        name: 'model.call',
        status: 'ok',
        output: { text: 'hello' },
        tokens: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      });
      expect(ends[0]?.durationMs).toEqual(expect.any(Number));
      expect(ends[1]).toMatchObject({
        name: 'tool.call',
        status: 'error',
        error: 'boom',
      });
      expect(ends[2]).toMatchObject({ name: 'agent.run', status: 'ok' });

      expect(events[6]).toMatchObject({
        event: 'trace.saved',
        traceId,
        path: join(tracesDir, `${String(traceId)}.json`),
      });
      const savedTrace = JSON.parse(
        readFileSync(join(tracesDir, `${String(traceId)}.json`), 'utf8'),
      ) as {
        traceId: string;
        name: string;
        status: string;
        output: unknown;
        tokens?: unknown;
        steps: { name: string; status: string; tokens?: unknown }[];
      };
      expect(savedTrace).toMatchObject({
        traceId,
        name: 'agent.run',
        status: 'ok',
        output: { text: 'hello' },
      });
      expect(savedTrace.steps).toEqual([
        expect.objectContaining({
          name: 'model.call',
          status: 'ok',
          tokens: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
        }),
        expect.objectContaining({ name: 'tool.call', status: 'error', error: 'boom' }),
      ]);

      expect(events[7]).toMatchObject({
        event: 'metrics.summary',
        metrics: {
          spans: {
            'agent.run': { count: 1, errors: 0 },
            'model.call': {
              count: 1,
              errors: 0,
              tokens: { input: 10, output: 5, total: 15 },
            },
            'tool.call': { count: 1, errors: 1 },
          },
        },
      });
    } finally {
      rmSync(tracesDir, { recursive: true, force: true });
    }
  });
});
