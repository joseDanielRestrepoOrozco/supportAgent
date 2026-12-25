export const DEFAULT_MODEL = 'gpt-6-luna';
export const DEFAULT_MAX_STEPS = 5;
export const DEFAULT_EMBEDDING_MODEL = 'voyage-4-large';
export const DEFAULT_RERANK_MODEL = 'rerank-3';
export const DEFAULT_WEAVIATE_HOST = 'localhost';
export const DEFAULT_WEAVIATE_PORT = 8080;
export const DEFAULT_WEAVIATE_GRPC_PORT = 50051;

export interface AppConfig {
  readonly apiKey: string;
  readonly model: string;
  readonly maxSteps: number;
}

export interface IngestionConfig {
  readonly apiKey: string;
  readonly embeddingModel: string;
  readonly rerankModel: string;
}

export interface WeaviateConfig {
  readonly host: string;
  readonly port: number;
  readonly grpcPort: number;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

type Env = Readonly<Record<string, string | undefined>>;

function parseMaxSteps(raw: string | undefined): number {
  if (raw === undefined || raw.trim().length === 0) {
    return DEFAULT_MAX_STEPS;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new ConfigError('AGENT_MAX_STEPS must be a positive integer.');
  }

  return parsed;
}

function parsePort(name: string, raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim().length === 0) {
    return fallback;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new ConfigError(`${name} must be an integer between 1 and 65535.`);
  }

  return parsed;
}

export function loadWeaviateConfig(env: Env = process.env): WeaviateConfig {
  return {
    host: env.WEAVIATE_HOST?.trim() || DEFAULT_WEAVIATE_HOST,
    port: parsePort('WEAVIATE_PORT', env.WEAVIATE_PORT, DEFAULT_WEAVIATE_PORT),
    grpcPort: parsePort('WEAVIATE_GRPC_PORT', env.WEAVIATE_GRPC_PORT, DEFAULT_WEAVIATE_GRPC_PORT),
  };
}

export function loadConfig(env: Env = process.env): AppConfig {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new ConfigError(
      'OPENAI_API_KEY is required. Copy .env.example to .env and set your OpenAI API key.',
    );
  }

  const configuredModel = env.OPENAI_MODEL?.trim();
  const model = configuredModel && configuredModel.length > 0 ? configuredModel : DEFAULT_MODEL;
  const maxSteps = parseMaxSteps(env.AGENT_MAX_STEPS);

  return { apiKey, model, maxSteps };
}

export function loadIngestionConfig(env: Env = process.env): IngestionConfig {
  const apiKey = env.VOYAGE_API_KEY?.trim();
  if (!apiKey) {
    throw new ConfigError(
      'VOYAGE_API_KEY is required. Copy .env.example to .env and set your Voyage AI API key.',
    );
  }

  const embeddingModel = env.VOYAGE_EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;
  const rerankModel = env.VOYAGE_RERANK_MODEL?.trim() || DEFAULT_RERANK_MODEL;

  return { apiKey, embeddingModel, rerankModel };
}
