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
# In another terminal, start the local Laya service on http://127.0.0.1:8000 (see "Router de tickets")
pnpm dev  # starts the API on http://localhost:3000
```

## Scripts

| Script                | Description                                      |
| --------------------- | ------------------------------------------------ |
| `pnpm dev`            | Start the Express API with environment variables |
| `pnpm build`          | Compile TypeScript to `dist/`                    |
| `pnpm start`          | Start the compiled Express API                   |
| `pnpm typecheck`      | Type-check with `tsc --noEmit`                   |
| `pnpm lint`           | Lint with Oxlint                                 |
| `pnpm lint:fix`       | Lint and auto-fix with Oxlint                    |
| `pnpm format`         | Format with Oxfmt                                |
| `pnpm format:check`   | Check formatting with Oxfmt                      |
| `pnpm test`           | Run unit tests with Vitest                       |
| `pnpm ingest:docs`    | Embed sections with Voyage and store chunks      |
| `pnpm weaviate:check` | Check the local Weaviate connection is ready     |
| `pnpm check`          | Run typecheck, lint, format check, and tests     |

## Architecture

```text
src/
├── api/              # Aplicación Express (rutas, entrada HTTP)
├── core/             # Configuración, observabilidad y core/llm (abstracción LLM)
├── router/           # Clasificación de tickets (puerto + adaptador Laya/Jev)
└── agents/
    └── rag/          # Agente RAG: retrieval, Voyage, Weaviate, tool search_kb
scripts/              # Utilidades de ingesta y chequeo de Weaviate
```

La API expone:

- `GET /health`
- `POST /rag/query` con `{ "prompt": "..." }` -> `{ "route": { "type", "confidence", "probabilities", "needsReview" }, "text": "..." | null }`

Toda consulta a `/rag/query` pasa primero por el router de tickets; si el router falla, el agente
RAG no se invoca y la respuesta es `500`. El agente RAG solo se invoca cuando el ticket es `faq` o
`technical` y `needsReview` es `false`; en cualquier otro caso la respuesta es `200` con la
clasificación y `text: null`.

## Environment variables

| Variable                 | Required  | Default                 | Description                                    |
| ------------------------ | --------- | ----------------------- | ---------------------------------------------- |
| `OPENAI_API_KEY`         | Yes       | —                       | OpenAI API key                                 |
| `OPENAI_MODEL`           | No        | `gpt-6-luna`            | OpenAI model id for the Responses API          |
| `AGENT_MAX_STEPS`        | No        | `5`                     | Maximum steps in the tool-calling loop         |
| `VOYAGE_API_KEY`         | Ingestion | —                       | Voyage AI API key for embeddings and reranking |
| `VOYAGE_EMBEDDING_MODEL` | No        | `voyage-4-large`        | Voyage AI embedding model used by ingestion    |
| `VOYAGE_RERANK_MODEL`    | No        | `rerank-3`              | Voyage AI reranking model used by ingestion    |
| `WEAVIATE_HOST`          | No        | `localhost`             | Local Weaviate host                            |
| `WEAVIATE_PORT`          | No        | `8080`                  | Local Weaviate HTTP port                       |
| `WEAVIATE_GRPC_PORT`     | No        | `50051`                 | Local Weaviate gRPC port                       |
| `ROUTER_BASE_URL`        | No        | `http://127.0.0.1:8000` | Base URL of the decision service               |
| `ROUTER_API_KEY`         | No        | —                       | Bearer token for the decision service          |
| `ROUTER_MODEL`           | No        | —                       | Model/checkpoint to pin; empty lets it route   |
| `ROUTER_MIN_CONFIDENCE`  | No        | `0.7`                   | Below this confidence, `needsReview` is true   |
| `ROUTER_TIMEOUT_MS`      | No        | `120000`                | Request timeout in milliseconds                |

## Router de tickets

`src/router/` classify a ticket into `faq | technical | complaint | action`. The domain only
knows the `ChoiceClassifier` port (`src/router/classifier.ts`); `createTicketRouter` adds the
ticket question, the confidence review threshold and the typed result.

The shipped adapter is `LayaClassifier`, which calls Laya's `POST /v1/systemone` endpoint. That
endpoint uses the same Jev-compatible wire protocol as TypeSafe's hosted Jev API, so switching
between local Laya and Jev is configuration, not code:

El servicio local de Laya vive en su propio proyecto, `../laya-service` (HTTP en
`http://127.0.0.1:8000`, checkpoint `multilingual`). Consulta su README para instalarlo y arrancarlo;
la primera petición descarga el checkpoint (~322M parámetros). Para usar GPU o el motor
vega (`laya.Agent(vegaml=True)`), consulta el README de Laya; el contrato HTTP no cambia.

```ts
const config = loadRouterConfig();
const router = createTicketRouter({
  classifier: new LayaClassifier(config),
  minConfidence: config.minConfidence,
});
const route = await router.route('Me cobraron dos veces la factura de marzo.');
// { type: 'action', confidence, probabilities, needsReview }
```

`src/api/main.ts` ya conecta este router: cada `POST /rag/query` lo llama antes del agente RAG y
devuelve la clasificación junto con la respuesta.

To use Jev (or any service speaking `/v1/systemone`), set `ROUTER_BASE_URL`, `ROUTER_API_KEY` and
`ROUTER_MODEL=jev-1`. To use a service with a different protocol, implement `ChoiceClassifier`
and pass it to `createTicketRouter`; the ticket logic and callers stay unchanged.

## Adding a tool

Implement the `AgentTool` port and register it in `src/agents/rag/rag-agent.ts`:

```ts
import type { LlmTool } from '../../core/llm/index.js';

export const echoTool: LlmTool<{ text: string }, { echoed: string }> = {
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

Implementa la interfaz `Llm` de `src/core/llm/` y conectala en `src/agents/rag/rag-agent.ts`. The application and domain layers stay untouched.

## License

MIT
