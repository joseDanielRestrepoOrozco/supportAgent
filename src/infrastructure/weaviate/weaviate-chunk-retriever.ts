import type { WeaviateClient } from '@weaviate/node';
import type { ChunkRetriever, RetrievedChunk } from '../../domain/rag/index.js';
import { DOCUMENT_CHUNKS_COLLECTION, type DocumentChunkProperties } from './document-chunks.js';

interface RawChunkProperties {
  readonly sectionId?: unknown;
  readonly heading?: unknown;
  readonly level?: unknown;
  readonly chunkIndex?: unknown;
  readonly content?: unknown;
}

function toRetrievedChunk(id: string, properties: RawChunkProperties): RetrievedChunk {
  if (
    typeof properties.sectionId !== 'string'
    || typeof properties.heading !== 'string'
    || typeof properties.level !== 'number'
    || typeof properties.chunkIndex !== 'number'
    || typeof properties.content !== 'string'
  ) {
    throw new Error('Weaviate returned a chunk with missing or invalid properties.');
  }

  return {
    id,
    sectionId: properties.sectionId,
    heading: properties.heading,
    level: properties.level,
    chunkIndex: properties.chunkIndex,
    content: properties.content,
  };
}

export class WeaviateChunkRetriever implements ChunkRetriever {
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
