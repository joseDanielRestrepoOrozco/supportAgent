export type SpanStatus = 'ok' | 'error';

export interface TokenUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
}

export interface SpanOutcome {
  readonly status?: SpanStatus;
  readonly output?: unknown;
  readonly error?: string;
  readonly tokens?: TokenUsage;
}

export interface Span {
  end(outcome?: SpanOutcome): void;
}

export interface StartSpanOptions {
  readonly parent?: Span;
  readonly input?: unknown;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

export interface Observability {
  startSpan(name: string, options?: StartSpanOptions): Span;
  flush(): void;
}

export const NOOP_OBSERVABILITY: Observability = {
  startSpan: () => ({ end: () => undefined }),
  flush: () => undefined,
};
