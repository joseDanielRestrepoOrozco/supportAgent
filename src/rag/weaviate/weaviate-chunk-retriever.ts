import type { WeaviateClient } from '@weaviate/node';
import { z } from 'zod';
import type { ChunkRetriever, RetrievedChunk } from '../types.js';
import { DOCUMENT_CHUNKS_COLLECTION, type DocumentChunkProperties } from './document-chunks.js';

const propertiesSchema = z.object({
  sectionId: z.string(),
  heading: z.string(),
  level: z.number(),
  chunkIndex: z.number(),
  content: z.string(),
});

function toRetrievedChunk(id: string, properties: unknown): RetrievedChunk {
  const parsed = propertiesSchema.safeParse(properties);
  if (!parsed.success) {
    throw new Error('Weaviate returned a chunk with missing or invalid properties.');
  }
  return { id, ...parsed.data };
}

export default class WeaviateChunkRetriever implements ChunkRetriever {
  private readonly client: WeaviateClient;

  constructor(client: WeaviateClient) {
    this.client = client;
  }

  async hybridSearch(
    query: string,
    queryVector: readonly number[],
    limit: number,
  ): Promise<RetrievedChunk[]> {
    const collection = this.client.collections.use<
      typeof DOCUMENT_CHUNKS_COLLECTION,
      DocumentChunkProperties
    >(DOCUMENT_CHUNKS_COLLECTION);
    const result = await collection.query.hybrid(query, {
      vector: [...queryVector],
      limit,
    });

    return result.objects.map((object) => toRetrievedChunk(object.uuid, object.properties));
  }
}
