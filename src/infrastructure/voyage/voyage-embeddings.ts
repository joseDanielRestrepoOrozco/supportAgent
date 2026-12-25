import { postVoyage, type FetchLike } from './voyage-http.js';

export interface VoyageChunk {
  readonly index: number;
  readonly text: string;
  readonly embedding: number[];
}

export interface VoyageEmbeddingsConfig {
  readonly apiKey: string;
  readonly model: string;
}

interface VoyageChunkPayload {
  readonly embedding?: unknown;
  readonly index?: unknown;
  readonly text?: unknown;
}

interface VoyageDocumentPayload {
  readonly data?: VoyageChunkPayload[];
  readonly index?: unknown;
}

interface VoyageResponsePayload {
  readonly data?: VoyageDocumentPayload[];
}

function parseChunks(document: VoyageDocumentPayload): VoyageChunk[] {
  const rawChunks = document.data;
  if (!Array.isArray(rawChunks)) {
    throw new Error('Voyage response did not include chunk embeddings.');
  }

  return rawChunks.map((chunk, position) => {
    if (
      typeof chunk.text !== 'string'
      || !Array.isArray(chunk.embedding)
      || !chunk.embedding.every((value) => typeof value === 'number')
    ) {
      throw new Error('Voyage response contains an invalid chunk embedding.');
    }

    return {
      index: typeof chunk.index === 'number' ? chunk.index : position,
      text: chunk.text,
      embedding: chunk.embedding as number[],
    };
  });
}

function parseDocuments(payload: VoyageResponsePayload, expected: number): VoyageChunk[][] {
  if (!Array.isArray(payload.data) || payload.data.length !== expected) {
    throw new Error('Voyage response did not include an embedding for every document.');
  }

  const results: VoyageChunk[][] = Array.from({ length: expected });
  payload.data.forEach((document, position) => {
    const index = typeof document.index === 'number' ? document.index : position;
    if (index < 0 || index >= expected) {
      throw new Error('Voyage response contains an out-of-range document index.');
    }
    results[index] = parseChunks(document);
  });

  return results;
}

export async function embedDocumentsChunks(
  contents: string[],
  config: VoyageEmbeddingsConfig,
  fetchFn: FetchLike = fetch,
): Promise<VoyageChunk[][]> {
  const response = await postVoyage(
    '/contextualizedembeddings',
    {
      inputs: contents,
      input_type: 'document',
      model: config.model,
      enable_auto_chunking: true,
      chunk_size: 512,
      chunk_overlap: 0,
    },
    config.apiKey,
    fetchFn,
  );

  return parseDocuments((await response.json()) as VoyageResponsePayload, contents.length);
}
