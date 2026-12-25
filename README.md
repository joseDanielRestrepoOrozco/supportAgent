# suport-agent

A TypeScript AI agent scaffolded with Clean Architecture and the official [OpenAI Node.js SDK](https://github.com/openai/openai-node) using the Responses API.

The agent runs a bounded multi-step tool loop and ships with a sample `current_time` tool.

## Requirements

- Node.js >= 24 (LTS)
- pnpm 12+

## Getting started

```bash
pnpm install
docker compose up -d
cp .env.example .env
# Set OPENAI_API_KEY in .env
pnpm weaviate:check
pnpm dev "What time is it in Buenos Aires?"
```

## Scripts

| Script                  | Description                                  |
| ----------------------- | -------------------------------------------- |
| `pnpm dev "<prompt>"`   | Run the CLI agent with environment variables |
| `pnpm build`            | Compile TypeScript to `dist/`                |
| `pnpm start "<prompt>"` | Run the compiled CLI agent                   |
| `pnpm typecheck`        | Type-check with `tsc --noEmit`               |
| `pnpm lint`             | Lint with Oxlint                             |
| `pnpm lint:fix`         | Lint and auto-fix with Oxlint                |
| `pnpm format`           | Format with Oxfmt                            |
| `pnpm format:check`     | Check formatting with Oxfmt                  |
| `pnpm test`             | Run unit tests with Vitest                   |
| `pnpm ingest:docs`      | Embed sections with Voyage and store chunks  |
| `pnpm weaviate:check`   | Check the local Weaviate connection is ready |
| `pnpm check`            | Run typecheck, lint, format check, and tests |

## Architecture

```text
src/
├── domain/           # Entities and ports (no external dependencies)
│   ├── agent/        # AgentRequest, AgentResult, AgentRunner, AgentTool
│   └── rag/          # QueryEmbedder, ChunkRetriever, ChunkReranker ports
├── application/      # Use cases orchestrating domain ports
│   ├── run-agent/    # RunAgentUseCase
│   └── retrieve-chunks/ # RetrieveChunksUseCase (embed, hybrid search, rerank)
├── infrastructure/   # Adapters implementing domain ports
│   ├── openai/       # OpenAI Responses API runner
│   ├── voyage/       # Voyage embeddings and reranking adapters
│   ├── weaviate/     # Weaviate chunk storage and hybrid search
│   ├── config/       # Environment configuration
│   └── tools/        # Agent tools (current_time)
└── interfaces/       # Delivery mechanisms
    └── cli/          # CLI entry point
```

Dependency rule: `domain` has no outward dependencies, `application` depends only on `domain`, `infrastructure` implements the domain ports, and `interfaces` compose everything.

## Environment variables

| Variable                 | Required  | Default          | Description                                    |
| ------------------------ | --------- | ---------------- | ---------------------------------------------- |
| `OPENAI_API_KEY`         | Yes       | —                | OpenAI API key                                 |
| `OPENAI_MODEL`           | No        | `gpt-6-luna`     | OpenAI model id for the Responses API          |
| `AGENT_MAX_STEPS`        | No        | `5`              | Maximum steps in the tool-calling loop         |
| `VOYAGE_API_KEY`         | Ingestion | —                | Voyage AI API key for embeddings and reranking |
| `VOYAGE_EMBEDDING_MODEL` | No        | `voyage-4-large` | Voyage AI embedding model used by ingestion    |
| `VOYAGE_RERANK_MODEL`    | No        | `rerank-3`       | Voyage AI reranking model used by ingestion    |
| `WEAVIATE_HOST`          | No        | `localhost`      | Local Weaviate host                            |
| `WEAVIATE_PORT`          | No        | `8080`           | Local Weaviate HTTP port                       |
| `WEAVIATE_GRPC_PORT`     | No        | `50051`          | Local Weaviate gRPC port                       |

## Adding a tool

Implement the `AgentTool` port and register it in `src/interfaces/cli/main.ts`:

```ts
import type { AgentTool } from '../../domain/agent/index.js';

export const echoTool: AgentTool<{ text: string }, { echoed: string }> = {
  name: 'echo',
  description: 'Echoes the provided text.',
  inputSchema: {
    type: 'object',
    properties: { text: { type: 'string' } },
    required: ['text'],
  },
  execute: ({ text }) => ({ echoed: text }),
};
```

## Changing the model provider

Implement the `AgentRunner` port in `src/infrastructure/` and wire it in `src/interfaces/cli/main.ts`. The application and domain layers stay untouched.

## License

MIT
