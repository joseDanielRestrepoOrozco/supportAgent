import { z } from 'zod';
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

const chunkSchema = z.object({
  text: z.string(),
  embedding: z.array(z.number()),
  index: z.number().optional(),
});

const documentSchema = z.object({
  data: z.array(chunkSchema),
  index: z.number().optional(),
});

const responseSchema = z.object({
  data: z.array(documentSchema),
});

function parseDocuments(payload: unknown, expected: number): VoyageChunk[][] {
  const parsed = responseSchema.safeParse(payload);
  if (!parsed.success || parsed.data.data.length !== expected) {
    throw new Error('Voyage response did not include an embedding for every document.');
  }

  const results: VoyageChunk[][] = Array.from({ length: expected });
  parsed.data.data.forEach((document, position) => {
    const index = document.index ?? position;
    if (index < 0 || index >= expected) {
      throw new Error('Voyage response contains an out-of-range document index.');
    }
    results[index] = document.data.map((chunk, chunkPosition) => ({
      index: chunk.index ?? chunkPosition,
      text: chunk.text,
      embedding: chunk.embedding,
    }));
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

  return parseDocuments(await response.json(), contents.length);
}
