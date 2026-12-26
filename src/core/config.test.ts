import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  loadConfig,
  loadDatabaseConfig,
  loadIngestionConfig,
  loadRouterConfig,
  loadWeaviateConfig,
} from './config.js';

describe('loadConfig', () => {
  it('uses defaults when only the API key is provided', () => {
    expect(loadConfig({ OPENAI_API_KEY: 'test-key' })).toEqual({
      apiKey: 'test-key',
      model: 'gpt-6-luna',
      faqModel: 'gpt-6-luna',
      diagnosticModel: 'gpt-6-luna',
      actionModel: 'gpt-6-luna',
      maxSteps: 5,
    });
  });

  it('reads model and max steps from the environment', () => {
    expect(
      loadConfig({
        OPENAI_API_KEY: 'test-key',
        OPENAI_MODEL: 'gpt-6.1-terra',
        OPENAI_FAQ_MODEL: 'gpt-6-luna',
        OPENAI_DIAGNOSTIC_MODEL: 'gpt-6.1-terra',
        OPENAI_ACTION_MODEL: 'gpt-6.2-sol',
        AGENT_MAX_STEPS: '3',
      }),
    ).toEqual({
      apiKey: 'test-key',
      model: 'gpt-6.1-terra',
      faqModel: 'gpt-6-luna',
      diagnosticModel: 'gpt-6.1-terra',
      actionModel: 'gpt-6.2-sol',
      maxSteps: 3,
    });
  });

  it('throws a helpful error when the API key is missing', () => {
    expect(() => loadConfig({})).toThrow('OPENAI_API_KEY is required');
  });

  it('throws when AGENT_MAX_STEPS is not a positive integer', () => {
    expect(() => loadConfig({ OPENAI_API_KEY: 'test-key', AGENT_MAX_STEPS: '0' })).toThrow(
      ConfigError,
    );
    expect(() => loadConfig({ OPENAI_API_KEY: 'test-key', AGENT_MAX_STEPS: 'abc' })).toThrow(
      ConfigError,
    );
  });
});

describe('loadWeaviateConfig', () => {
  it('uses local defaults when nothing is configured', () => {
    expect(loadWeaviateConfig({})).toEqual({
      host: 'localhost',
      port: 8080,
      grpcPort: 50051,
    });
  });

  it('reads host and ports from the environment', () => {
    expect(
      loadWeaviateConfig({
        WEAVIATE_HOST: 'weaviate',
        WEAVIATE_PORT: '8081',
        WEAVIATE_GRPC_PORT: '50052',
      }),
    ).toEqual({ host: 'weaviate', port: 8081, grpcPort: 50052 });
  });

  it('throws when a port is invalid', () => {
    expect(() => loadWeaviateConfig({ WEAVIATE_PORT: '0' })).toThrow(ConfigError);
    expect(() => loadWeaviateConfig({ WEAVIATE_GRPC_PORT: '99999' })).toThrow(ConfigError);
    expect(() => loadWeaviateConfig({ WEAVIATE_PORT: 'abc' })).toThrow(ConfigError);
  });
});

describe('loadRouterConfig', () => {
  it('uses local defaults when nothing is configured', () => {
    expect(loadRouterConfig({})).toEqual({
      baseUrl: 'http://127.0.0.1:8000',
      minConfidence: 0.7,
      timeoutMs: 120_000,
    });
  });

  it('reads the router service settings from the environment', () => {
    expect(
      loadRouterConfig({
        ROUTER_BASE_URL: 'https://jev.example.com/',
        ROUTER_API_KEY: 'router-key',
        ROUTER_MODEL: 'jev-1',
        ROUTER_MIN_CONFIDENCE: '0.85',
        ROUTER_TIMEOUT_MS: '5000',
      }),
    ).toEqual({
      baseUrl: 'https://jev.example.com/',
      apiKey: 'router-key',
      model: 'jev-1',
      minConfidence: 0.85,
      timeoutMs: 5000,
    });
  });

  it('rejects an invalid confidence threshold or timeout', () => {
    expect(() => loadRouterConfig({ ROUTER_MIN_CONFIDENCE: '1.5' })).toThrow(ConfigError);
    expect(() => loadRouterConfig({ ROUTER_MIN_CONFIDENCE: 'abc' })).toThrow(ConfigError);
    expect(() => loadRouterConfig({ ROUTER_TIMEOUT_MS: '0' })).toThrow(ConfigError);
  });
});

describe('loadDatabaseConfig', () => {
  it('uses the local default when DATABASE_URL is missing', () => {
    expect(loadDatabaseConfig({})).toEqual({
      url: 'postgres://support:support@localhost:5432/support_agent',
    });
  });

  it('reads DATABASE_URL from the environment', () => {
    expect(loadDatabaseConfig({ DATABASE_URL: 'postgres://user:pass@db:5432/app' })).toEqual({
      url: 'postgres://user:pass@db:5432/app',
    });
  });
});

describe('loadIngestionConfig', () => {
  it('uses defaults when only the Voyage API key is provided', () => {
    expect(loadIngestionConfig({ VOYAGE_API_KEY: 'voyage-key' })).toEqual({
      apiKey: 'voyage-key',
      embeddingModel: 'voyage-4-large',
      rerankModel: 'rerank-3',
    });
  });

  it('reads embedding and rerank models from the environment', () => {
    expect(
      loadIngestionConfig({
        VOYAGE_API_KEY: 'voyage-key',
        VOYAGE_EMBEDDING_MODEL: 'voyage-4-lite',
        VOYAGE_RERANK_MODEL: 'rerank-3-lite',
      }),
    ).toEqual({
      apiKey: 'voyage-key',
      embeddingModel: 'voyage-4-lite',
      rerankModel: 'rerank-3-lite',
    });
  });

  it('throws when the Voyage API key is missing', () => {
    expect(() => loadIngestionConfig({})).toThrow('VOYAGE_API_KEY is required');
  });
});
