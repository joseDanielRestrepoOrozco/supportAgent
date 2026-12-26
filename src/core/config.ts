import { z } from 'zod';

export const DEFAULT_MODEL = 'gpt-6-luna';
export const DEFAULT_MAX_STEPS = 5;
export const DEFAULT_DATABASE_URL = 'postgres://support:support@localhost:5432/support_agent';
export const DEFAULT_EMBEDDING_MODEL = 'voyage-4-large';
export const DEFAULT_RERANK_MODEL = 'rerank-3';
export const DEFAULT_WEAVIATE_HOST = 'localhost';
export const DEFAULT_WEAVIATE_PORT = 8080;
export const DEFAULT_WEAVIATE_GRPC_PORT = 50051;
export const DEFAULT_ROUTER_BASE_URL = 'http://127.0.0.1:8000';
export const DEFAULT_ROUTER_MIN_CONFIDENCE = 0.7;
export const DEFAULT_ROUTER_TIMEOUT_MS = 120_000;
export const DEFAULT_LANGFUSE_BASE_URL = 'https://cloud.langfuse.com';

export interface AppConfig {
  readonly apiKey: string;
  readonly model: string;
  readonly faqModel: string;
  readonly diagnosticModel: string;
  readonly actionModel: string;
  readonly maxSteps: number;
}

export interface DatabaseConfig {
  readonly url: string;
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

export interface RouterConfig {
  readonly baseUrl: string;
  readonly apiKey?: string;
  readonly model?: string;
  readonly minConfidence: number;
  readonly timeoutMs: number;
}

export interface LangfuseConfig {
  readonly publicKey: string;
  readonly secretKey: string;
  readonly baseUrl: string;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

type Env = Readonly<Record<string, string | undefined>>;

const envString = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined),
    schema,
  );

const envNumber = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() !== '' ? Number(value) : undefined),
    schema,
  );

const envPort = (fallback: number) => {
  const message = 'must be an integer between 1 and 65535.';
  return envNumber(
    z
      .number({ error: message })
      .int({ error: message })
      .min(1, message)
      .max(65535, message)
      .default(fallback),
  );
};

const envInt = (fallback: number) => {
  const message = 'must be a positive integer.';
  return envNumber(
    z.number({ error: message }).int({ error: message }).min(1, message).default(fallback),
  );
};

const envRatio = (fallback: number) => {
  const message = 'must be a number between 0 and 1.';
  return envNumber(z.number({ error: message }).min(0, message).max(1, message).default(fallback));
};

const requiredString = (message: string) => envString(z.string({ error: message }));

function parseEnv<T extends z.ZodType>(schema: T, env: Env): z.output<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue?.path.join('.') ?? '';
    throw new ConfigError(`${field} ${issue?.message ?? 'Invalid configuration.'}`.trim());
  }
  return result.data;
}

const appConfigSchema = z
  .object({
    OPENAI_API_KEY: requiredString(
      'is required. Copy .env.example to .env and set your OpenAI API key.',
    ),
    OPENAI_MODEL: envString(z.string().default(DEFAULT_MODEL)),
    OPENAI_FAQ_MODEL: envString(z.string().optional()),
    OPENAI_DIAGNOSTIC_MODEL: envString(z.string().optional()),
    OPENAI_ACTION_MODEL: envString(z.string().optional()),
    AGENT_MAX_STEPS: envInt(DEFAULT_MAX_STEPS),
  })
  .transform((env) => ({
    apiKey: env.OPENAI_API_KEY,
    model: env.OPENAI_MODEL,
    faqModel: env.OPENAI_FAQ_MODEL ?? env.OPENAI_MODEL,
    diagnosticModel: env.OPENAI_DIAGNOSTIC_MODEL ?? env.OPENAI_MODEL,
    actionModel: env.OPENAI_ACTION_MODEL ?? env.OPENAI_MODEL,
    maxSteps: env.AGENT_MAX_STEPS,
  }));

const databaseConfigSchema = z
  .object({
    DATABASE_URL: envString(z.string().default(DEFAULT_DATABASE_URL)),
  })
  .transform((env) => ({ url: env.DATABASE_URL }));

const ingestionConfigSchema = z
  .object({
    VOYAGE_API_KEY: requiredString(
      'is required. Copy .env.example to .env and set your Voyage AI API key.',
    ),
    VOYAGE_EMBEDDING_MODEL: envString(z.string().default(DEFAULT_EMBEDDING_MODEL)),
    VOYAGE_RERANK_MODEL: envString(z.string().default(DEFAULT_RERANK_MODEL)),
  })
  .transform((env) => ({
    apiKey: env.VOYAGE_API_KEY,
    embeddingModel: env.VOYAGE_EMBEDDING_MODEL,
    rerankModel: env.VOYAGE_RERANK_MODEL,
  }));

const weaviateConfigSchema = z
  .object({
    WEAVIATE_HOST: envString(z.string().default(DEFAULT_WEAVIATE_HOST)),
    WEAVIATE_PORT: envPort(DEFAULT_WEAVIATE_PORT),
    WEAVIATE_GRPC_PORT: envPort(DEFAULT_WEAVIATE_GRPC_PORT),
  })
  .transform((env) => ({
    host: env.WEAVIATE_HOST,
    port: env.WEAVIATE_PORT,
    grpcPort: env.WEAVIATE_GRPC_PORT,
  }));

const routerConfigSchema = z
  .object({
    ROUTER_BASE_URL: envString(z.string().default(DEFAULT_ROUTER_BASE_URL)),
    ROUTER_API_KEY: envString(z.string().optional()),
    ROUTER_MODEL: envString(z.string().optional()),
    ROUTER_MIN_CONFIDENCE: envRatio(DEFAULT_ROUTER_MIN_CONFIDENCE),
    ROUTER_TIMEOUT_MS: envInt(DEFAULT_ROUTER_TIMEOUT_MS),
  })
  .transform((env) => ({
    baseUrl: env.ROUTER_BASE_URL,
    ...(env.ROUTER_API_KEY ? { apiKey: env.ROUTER_API_KEY } : {}),
    ...(env.ROUTER_MODEL ? { model: env.ROUTER_MODEL } : {}),
    minConfidence: env.ROUTER_MIN_CONFIDENCE,
    timeoutMs: env.ROUTER_TIMEOUT_MS,
  }));

const langfuseConfigSchema = z
  .object({
    LANGFUSE_PUBLIC_KEY: envString(z.string().optional()),
    LANGFUSE_SECRET_KEY: envString(z.string().optional()),
    LANGFUSE_BASE_URL: envString(z.string().default(DEFAULT_LANGFUSE_BASE_URL)),
  })
  .transform((env) => ({
    publicKey: env.LANGFUSE_PUBLIC_KEY,
    secretKey: env.LANGFUSE_SECRET_KEY,
    baseUrl: env.LANGFUSE_BASE_URL,
  }));

export function loadRouterConfig(env: Env = process.env): RouterConfig {
  return parseEnv(routerConfigSchema, env);
}

export function loadLangfuseConfig(env: Env = process.env): LangfuseConfig | undefined {
  const parsed = parseEnv(langfuseConfigSchema, env);
  if (parsed.publicKey === undefined && parsed.secretKey === undefined) {
    return undefined;
  }
  if (parsed.publicKey === undefined) {
    throw new ConfigError('LANGFUSE_PUBLIC_KEY is required when LANGFUSE_SECRET_KEY is set.');
  }
  if (parsed.secretKey === undefined) {
    throw new ConfigError('LANGFUSE_SECRET_KEY is required when LANGFUSE_PUBLIC_KEY is set.');
  }
  return {
    publicKey: parsed.publicKey,
    secretKey: parsed.secretKey,
    baseUrl: parsed.baseUrl,
  };
}

export function loadWeaviateConfig(env: Env = process.env): WeaviateConfig {
  return parseEnv(weaviateConfigSchema, env);
}

export function loadConfig(env: Env = process.env): AppConfig {
  return parseEnv(appConfigSchema, env);
}

export function loadIngestionConfig(env: Env = process.env): IngestionConfig {
  return parseEnv(ingestionConfigSchema, env);
}

export function loadDatabaseConfig(env: Env = process.env): DatabaseConfig {
  return parseEnv(databaseConfigSchema, env);
}
