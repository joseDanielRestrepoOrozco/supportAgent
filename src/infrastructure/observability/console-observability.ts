import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  Observability,
  Span,
  SpanOutcome,
  SpanStatus,
  StartSpanOptions,
  TokenUsage,
} from '../../domain/observability/index.js';

export type LogWriter = (line: string) => void;

export interface ConsoleObservabilityOptions {
  readonly write?: LogWriter;
  readonly tracesDir?: string;
}

interface SpanMetrics {
  count: number;
  errors: number;
  totalDurationMs: number;
  minDurationMs: number;
  maxDurationMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

interface TraceSpan {
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly name: string;
  readonly startedAt: string;
  readonly input?: unknown;
  readonly attributes?: Readonly<Record<string, unknown>>;
  endedAt?: string;
  durationMs?: number;
  status?: SpanStatus;
  output?: unknown;
  error?: string;
  tokens?: TokenUsage;
}

interface ActiveTrace {
  readonly traceId: string;
  root: TraceSpan | undefined;
  readonly steps: TraceSpan[];
}

function roundMs(value: number): number {
  return Number(value.toFixed(3));
}

export class ConsoleObservability implements Observability {
  private readonly write: LogWriter;
  private readonly tracesDir: string;
  private readonly metrics = new Map<string, SpanMetrics>();
  private readonly traces = new Map<string, ActiveTrace>();
  private readonly contexts = new WeakMap<
    Span,
    { readonly traceId: string; readonly spanId: string }
  >();

  constructor(options: ConsoleObservabilityOptions = {}) {
    this.write =
      options.write
      ?? ((line) => {
        process.stderr.write(line);
      });
    this.tracesDir = options.tracesDir ?? resolve(process.cwd(), 'traces');
  }

  startSpan(name: string, options: StartSpanOptions = {}): Span {
    const parentContext =
      options.parent === undefined ? undefined : this.contexts.get(options.parent);
    const traceId = parentContext?.traceId ?? randomUUID();
    const spanId = randomUUID();
    const parentSpanId = parentContext?.spanId;
    const startedAt = performance.now();
    const startedAtIso = new Date().toISOString();
    let ended = false;

    let trace = this.traces.get(traceId);
    if (trace === undefined) {
      trace = { traceId, root: undefined, steps: [] };
      this.traces.set(traceId, trace);
    }

    const entry: TraceSpan = {
      spanId,
      ...(parentSpanId === undefined ? {} : { parentSpanId }),
      name,
      startedAt: startedAtIso,
      ...(options.input === undefined ? {} : { input: options.input }),
      ...(options.attributes === undefined ? {} : { attributes: options.attributes }),
    };
    if (parentSpanId === undefined) {
      trace.root = entry;
    } else {
      trace.steps.push(entry);
    }

    this.writeJson({
      timestamp: startedAtIso,
      level: 'info',
      event: 'span.start',
      traceId,
      spanId,
      ...(parentSpanId === undefined ? {} : { parentSpanId }),
      name,
      ...(options.input === undefined ? {} : { input: options.input }),
      ...(options.attributes === undefined ? {} : { attributes: options.attributes }),
    });

    const span: Span = {
      end: (outcome: SpanOutcome = {}) => {
        if (ended) {
          return;
        }
        ended = true;

        const status = outcome.status ?? 'ok';
        const endedAtIso = new Date().toISOString();
        const durationMs = roundMs(performance.now() - startedAt);
        entry.endedAt = endedAtIso;
        entry.durationMs = durationMs;
        entry.status = status;
        if (outcome.tokens !== undefined) {
          entry.tokens = outcome.tokens;
        }
        if (outcome.output !== undefined) {
          entry.output = outcome.output;
        }
        if (outcome.error !== undefined) {
          entry.error = outcome.error;
        }

        this.writeJson({
          timestamp: endedAtIso,
          level: status === 'error' ? 'error' : 'info',
          event: 'span.end',
          traceId,
          spanId,
          ...(parentSpanId === undefined ? {} : { parentSpanId }),
          name,
          durationMs,
          status,
          ...(outcome.tokens === undefined ? {} : { tokens: outcome.tokens }),
          ...(outcome.output === undefined ? {} : { output: outcome.output }),
          ...(outcome.error === undefined ? {} : { error: outcome.error }),
        });
        this.recordMetric(name, durationMs, status, outcome.tokens);

        if (parentSpanId === undefined) {
          this.saveTrace(trace);
          this.traces.delete(traceId);
        }
      },
    };
    this.contexts.set(span, { traceId, spanId });
    return span;
  }

  flush(): void {
    const spans: Record<string, unknown> = {};
    for (const [name, metric] of this.metrics) {
      spans[name] = {
        count: metric.count,
        errors: metric.errors,
        durationMs: {
          total: roundMs(metric.totalDurationMs),
          average: roundMs(metric.totalDurationMs / metric.count),
          min: roundMs(metric.minDurationMs),
          max: roundMs(metric.maxDurationMs),
        },
        tokens: {
          input: metric.inputTokens,
          output: metric.outputTokens,
          total: metric.totalTokens,
        },
      };
    }

    this.writeJson({
      timestamp: new Date().toISOString(),
      level: 'info',
      event: 'metrics.summary',
      metrics: { spans },
    });
  }

  private saveTrace(trace: ActiveTrace): void {
    const { root, steps, traceId } = trace;
    if (root === undefined) {
      return;
    }

    const traceDocument = {
      traceId,
      name: root.name,
      startedAt: root.startedAt,
      endedAt: root.endedAt,
      durationMs: root.durationMs,
      status: root.status,
      ...(root.input === undefined ? {} : { input: root.input }),
      ...(root.output === undefined ? {} : { output: root.output }),
      ...(root.error === undefined ? {} : { error: root.error }),
      ...(root.tokens === undefined ? {} : { tokens: root.tokens }),
      ...(root.attributes === undefined ? {} : { attributes: root.attributes }),
      steps,
    };
    const path = resolve(this.tracesDir, `${traceId}.json`);

    try {
      mkdirSync(this.tracesDir, { recursive: true });
      writeFileSync(path, `${JSON.stringify(traceDocument, null, 2)}\n`, 'utf8');
      this.writeJson({
        timestamp: new Date().toISOString(),
        level: 'info',
        event: 'trace.saved',
        traceId,
        path,
      });
    } catch (error) {
      this.writeJson({
        timestamp: new Date().toISOString(),
        level: 'error',
        event: 'trace.save.failed',
        traceId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private recordMetric(
    name: string,
    durationMs: number,
    status: string,
    tokens: TokenUsage | undefined,
  ): void {
    const metric = this.metrics.get(name) ?? {
      count: 0,
      errors: 0,
      totalDurationMs: 0,
      minDurationMs: Number.POSITIVE_INFINITY,
      maxDurationMs: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
    };
    metric.count += 1;
    if (status === 'error') {
      metric.errors += 1;
    }
    metric.totalDurationMs += durationMs;
    metric.minDurationMs = Math.min(metric.minDurationMs, durationMs);
    metric.maxDurationMs = Math.max(metric.maxDurationMs, durationMs);
    if (tokens !== undefined) {
      metric.inputTokens += tokens.inputTokens;
      metric.outputTokens += tokens.outputTokens;
      metric.totalTokens += tokens.totalTokens;
    }
    this.metrics.set(name, metric);
  }

  private writeJson(entry: Record<string, unknown>): void {
    this.write(`${JSON.stringify(entry)}\n`);
  }
}
