import { createHash } from 'node:crypto';
import { type DataObject, type WeaviateClient, vectors } from '@weaviate/node';
import type { VoyageChunk } from '../voyage/voyage-embeddings.js';

export const DOCUMENT_CHUNKS_COLLECTION = 'DocumentChunk';

export interface DocumentSection {
  readonly id: string;
  readonly level: number;
  readonly heading: string;
  readonly content: string;
}

export interface DocumentChunkProperties {
  readonly [key: string]: string | number;
  readonly sectionId: string;
  readonly heading: string;
  readonly level: number;
  readonly chunkIndex: number;
  readonly content: string;
}

function chunkObjectId(sectionId: string, chunkIndex: number): string {
  const hash = createHash('sha1').update(`${sectionId}:${chunkIndex}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function toWeaviateObjects(
  section: DocumentSection,
  chunks: VoyageChunk[],
): DataObject<DocumentChunkProperties>[] {
  return chunks.map((chunk) => ({
    id: chunkObjectId(section.id, chunk.index),
    properties: {
      sectionId: section.id,
      heading: section.heading,
      level: section.level,
      chunkIndex: chunk.index,
      content: chunk.text,
    },
    vectors: chunk.embedding,
  }));
}

export async function ensureDocumentChunksCollection(client: WeaviateClient) {
  if (await client.collections.exists(DOCUMENT_CHUNKS_COLLECTION)) {
    return client.collections.get<DocumentChunkProperties>(DOCUMENT_CHUNKS_COLLECTION);
  }

  return client.collections.create<DocumentChunkProperties>({
    name: DOCUMENT_CHUNKS_COLLECTION,
    properties: [
      { name: 'sectionId', dataType: 'text' },
      { name: 'heading', dataType: 'text' },
      { name: 'level', dataType: 'int' },
      { name: 'chunkIndex', dataType: 'int' },
      { name: 'content', dataType: 'text' },
    ],
    vectorizers: vectors.selfProvided(),
  });
}
