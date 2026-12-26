import { NodeSDK } from '@opentelemetry/sdk-node';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import type { LangfuseConfig } from './config.js';

const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const SECRET_KEY_PATTERN = /\b(?:sk|pk|pa)-[A-Za-z0-9_-]{16,}\b/g;

export interface LangfuseTracing {
  readonly enabled: boolean;
  flush(): Promise<void>;
  shutdown(): Promise<void>;
}

const DISABLED_TRACING: LangfuseTracing = {
  enabled: false,
  async flush() {},
  async shutdown() {},
};

export function maskLangfuseData({ data }: { readonly data: unknown }): unknown {
  if (typeof data === 'string') {
    return data
      .replace(EMAIL_PATTERN, '[redacted-email]')
      .replace(SECRET_KEY_PATTERN, '[redacted-key]');
  }
  if (Array.isArray(data)) {
    return data.map((item) => maskLangfuseData({ data: item }));
  }
  if (data !== null && typeof data === 'object') {
    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [key, maskLangfuseData({ data: value })]),
    );
  }
  return data;
}

export function startLangfuseTracing(config: LangfuseConfig | undefined): LangfuseTracing {
  if (config === undefined) {
    return DISABLED_TRACING;
  }

  const spanProcessor = new LangfuseSpanProcessor({
    publicKey: config.publicKey,
    secretKey: config.secretKey,
    baseUrl: config.baseUrl,
    mask: maskLangfuseData,
  });
  const sdk = new NodeSDK({
    serviceName: 'suport-agent',
    spanProcessors: [spanProcessor],
    metricReaders: [],
    logRecordProcessors: [],
  });
  sdk.start();

  return {
    enabled: true,
    async flush() {
      await spanProcessor.forceFlush();
    },
    async shutdown() {
      await sdk.shutdown();
    },
  };
}
