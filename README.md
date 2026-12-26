# suport-agent

A TypeScript AI agent scaffolded with Clean Architecture and the official [OpenAI Node.js SDK](https://github.com/openai/openai-node) using the Responses API.

The app triages support tickets, runs specialized OpenAI agents with tools over a knowledge base,
PostgreSQL support data and Weaviate, and gates replies and actions behind human approval.

## Requirements

- Node.js >= 24 (LTS)
- pnpm 12+
- Docker with Compose for Weaviate and PostgreSQL

## Getting started

```bash
pnpm install
docker compose up -d
cp .env.example .env
# Set OPENAI_API_KEY and VOYAGE_API_KEY in .env
pnpm db:migrate
pnpm db:seed
pnpm weaviate:check
# In another terminal, start the local Laya service on http://127.0.0.1:8000 (see "Router de tickets")
pnpm dev  # starts the API on http://localhost:3000
```

## Scripts

| Script                | Description                                                    |
| --------------------- | -------------------------------------------------------------- |
| `pnpm dev`            | Start the Express API in watch mode with environment variables |
| `pnpm build`          | Compile TypeScript to `dist/`                                  |
| `pnpm start`          | Start the compiled Express API                                 |
| `pnpm typecheck`      | Type-check with `tsc --noEmit`                                 |
| `pnpm lint`           | Lint with Oxlint                                               |
| `pnpm lint:fix`       | Lint and auto-fix with Oxlint                                  |
| `pnpm format`         | Format with Oxfmt                                              |
| `pnpm format:check`   | Check formatting with Oxfmt                                    |
| `pnpm test`           | Run unit tests with Vitest                                     |
| `pnpm db:migrate`     | Apply pending PostgreSQL migrations                            |
| `pnpm db:seed`        | Seed demo customers, logs and resolved tickets                 |
| `pnpm ingest:docs`    | Embed sections with Voyage and store chunks                    |
| `pnpm weaviate:check` | Check the local Weaviate connection is ready                   |
| `pnpm check`          | Run typecheck, lint, format check, and tests                   |

## Architecture

```text
src/
├── agents/           # Un subdirectorio por agente: agent.ts, tools.ts, prompt.ts
│   ├── faq/          # Agente FAQ (RAG + search_kb)
│   ├── diagnostic/   # Agente de diagnóstico técnico
│   ├── action/       # Agente de propuestas de acción
│   ├── shared/       # Tools de solo lectura compartidas (customer, logs, similares)
│   └── index.ts      # Composición de los agentes
├── api/              # Aplicación Express (rutas, entrada HTTP)
├── core/             # Configuración, observabilidad (consola + Langfuse/OTel) y core/llm
├── rag/              # Retrieval RAG, Voyage y Weaviate
├── router/           # Flujo de tickets
│   ├── classification/ # Clasificador (puerto + adaptador Laya) y ticket router
│   ├── triage/       # Orquestación del triage y estados/contratos del ticket
│   ├── approvals/    # Aprobaciones humanas, side effects y distancia de edición
│   ├── escalations/  # Revisión de escalaciones
│   ├── metrics/      # Resumen de métricas
│   ├── store/        # Puertos de persistencia y adaptador PostgreSQL
│   ├── shared/       # Contratos de agentes, datos de soporte y AppError
│   └── index.ts      # Fachada del módulo
db/migrations/        # Migraciones SQL de PostgreSQL
scripts/              # Ingesta, migraciones, seed y chequeo de Weaviate
```

La API expone:

- `GET /health`
- `POST /tickets/triage` con `{ "ticketId"?, "customerId", "message" }` -> resultado según la ruta (la respuesta incluye `route.type`, sin métricas internas del clasificador)
- `GET /approvals?status=pending`, `GET /approvals/:id`
- `POST /approvals/:id` con `{ "decision": "approve" | "reject", "finalText"?, "reviewer"? }`
- `POST /escalations/:id/review` con `{ "reviewOutcome": "correct" | "incorrect" }`
- `GET /metrics/summary`

### Triage y aprobaciones humanas

- `faq` → agente FAQ con `search_kb`; genera un borrador y queda pendiente de aprobación antes de enviarse.
- `technical` → agente de diagnóstico con `get_customer`, `get_service_logs` y `search_similar_tickets`; deja borrador enriquecido y escalamiento para el equipo humano.
- `complaint` → no responde; crea un escalamiento directo con resumen del cliente y el mensaje.
- `action` → agente de acciones; solo genera una propuesta validada con Zod. `execute_action` se ejecuta únicamente cuando un humano aprueba la propuesta.
- Los efectos secundarios (`send_reply`, `execute_action`) no son tools expuestas al LLM y en esta etapa se registran en stdout/PostgreSQL.

### Observabilidad con Langfuse

Cuando `LANGFUSE_PUBLIC_KEY` y `LANGFUSE_SECRET_KEY` están configuradas, cada triage se exporta a Langfuse como una traza con esta jerarquía:

- `triage-support-ticket` (raíz, tipo `agent`) con `input`, `output`, `userId` del cliente y `sessionId` del ticket cuando se envía.
- `classify-ticket` (hijo) con el tipo de ruta y las métricas internas del clasificador (`confidence`, `probabilities`, `needsReview`) como metadata.
- Agente invocado (`answer-faq-ticket`, `diagnose-technical-ticket` o `propose-support-action`, tipo `agent`).
  - Cada llamada a OpenAI Responses es una observación `generation` vía `observeOpenAI` (modelo, tokens, herramientas, errores).
  - Cada tool (`search_kb`, `get_customer`, `get_service_logs`, `search_similar_tickets`) es una observación `tool` hermana de la generación que la solicitó.

El processor de Langfuse redacta emails y claves con formato `sk-`/`pk-`/`pa-` en inputs, outputs y metadata de las observaciones antes de exportar. Añade las claves en `.env` (ver `.env.example`); si faltan, la aplicación arranca sin exportar trazas.

## Environment variables

| Variable                       | Required  | Default                                                   | Description                                          |
| ------------------------------ | --------- | --------------------------------------------------------- | ---------------------------------------------------- |
| `OPENAI_API_KEY`               | Yes       | —                                                         | OpenAI API key                                       |
| `OPENAI_MODEL`                 | No        | `gpt-6-luna`                                              | OpenAI model id base for the Responses API           |
| `OPENAI_FAQ_MODEL`             | No        | `OPENAI_MODEL`                                            | Optional FAQ agent model override                    |
| `OPENAI_DIAGNOSTIC_MODEL`      | No        | `OPENAI_MODEL`                                            | Optional diagnostic agent model override             |
| `OPENAI_ACTION_MODEL`          | No        | `OPENAI_MODEL`                                            | Optional action agent model override                 |
| `AGENT_MAX_STEPS`              | No        | `5`                                                       | Maximum steps in the tool-calling loop               |
| `DATABASE_URL`                 | No        | `postgres://support:support@localhost:5432/support_agent` | PostgreSQL connection URL                            |
| `VOYAGE_API_KEY`               | Ingestion | —                                                         | Voyage AI API key for embeddings and reranking       |
| `VOYAGE_EMBEDDING_MODEL`       | No        | `voyage-4-large`                                          | Voyage AI embedding model used by ingestion          |
| `VOYAGE_RERANK_MODEL`          | No        | `rerank-3`                                                | Voyage AI reranking model used by ingestion          |
| `WEAVIATE_HOST`                | No        | `localhost`                                               | Local Weaviate host                                  |
| `WEAVIATE_PORT`                | No        | `8080`                                                    | Local Weaviate HTTP port                             |
| `WEAVIATE_GRPC_PORT`           | No        | `50051`                                                   | Local Weaviate gRPC port                             |
| `ROUTER_BASE_URL`              | No        | `http://127.0.0.1:8000`                                   | Base URL of the decision service                     |
| `ROUTER_API_KEY`               | No        | —                                                         | Bearer token for the decision service                |
| `ROUTER_MODEL`                 | No        | —                                                         | Model/checkpoint to pin; empty lets it route         |
| `ROUTER_MIN_CONFIDENCE`        | No        | `0.7`                                                     | Below this confidence, `needsReview` is true         |
| `ROUTER_TIMEOUT_MS`            | No        | `120000`                                                  | Request timeout in milliseconds                      |
| `LANGFUSE_PUBLIC_KEY`          | No        | —                                                         | Langfuse public key; tracing is disabled when empty  |
| `LANGFUSE_SECRET_KEY`          | No        | —                                                         | Langfuse secret key; must be set with the public key |
| `LANGFUSE_BASE_URL`            | No        | `https://cloud.langfuse.com`                              | Langfuse Cloud region or self-hosted URL             |
| `LANGFUSE_TRACING_ENVIRONMENT` | No        | —                                                         | Environment label shown on Langfuse traces           |

## Router de tickets

`src/router/` classify a ticket into `faq | technical | complaint | action`. The domain only
knows the `ChoiceClassifier` port (`src/router/classification/classifier.ts`);
`createTicketRouter` adds the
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

`src/router/triage/ticket-triage.ts` es el agente router/orquestador: llama al clasificador y deriva cada
ticket a `faq`, `diagnostic`, `action` o al escalamiento directo de `complaint`.

To use Jev (or any service speaking `/v1/systemone`), set `ROUTER_BASE_URL`, `ROUTER_API_KEY` and
`ROUTER_MODEL=jev-1`. To use a service with a different protocol, implement `ChoiceClassifier`
and pass it to `createTicketRouter`; the ticket logic and callers stay unchanged.

## Adding a tool

Implementa el tool en `src/agents/shared/support-tools.ts` (si es compartido) o en la carpeta del
agente que corresponda, y registralo en `src/agents/<caso>/tools.ts`:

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

Implementa la interfaz `Llm` de `src/core/llm/` y conectala en el `agent.ts` del caso correspondiente dentro de `src/agents/`. The application and domain layers stay untouched.

## License

MIT
