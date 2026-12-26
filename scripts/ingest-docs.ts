import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { connectToLocal } from '@weaviate/node';
import { z } from 'zod';
import { embedDocumentsChunks } from '../src/agents/rag/voyage/voyage-embeddings.js';
import { loadIngestionConfig, loadWeaviateConfig } from '../src/core/config.js';
import {
  DOCUMENT_CHUNKS_COLLECTION,
  ensureDocumentChunksCollection,
  toWeaviateObjects,
  type DocumentSection,
} from '../src/agents/rag/weaviate/document-chunks.js';

const MAX_BATCH_CHARS = 20_000;

export function batchSections(
  sections: DocumentSection[],
  maxChars = MAX_BATCH_CHARS,
): DocumentSection[][] {
  const batches: DocumentSection[][] = [];
  let current: DocumentSection[] = [];
  let currentChars = 0;

  for (const section of sections) {
    const size = section.content.length;
    if (current.length > 0 && currentChars + size > maxChars) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(section);
    currentChars += size;
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

const sectionsSchema = z.array(
  z.object({
    id: z.string(),
    level: z.number(),
    heading: z.string(),
    content: z.string(),
  }),
);

function readSections(path: string): DocumentSection[] {
  const parsed = sectionsSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
  if (!parsed.success) {
    throw new Error(`${path} must contain a JSON array of sections.`);
  }
  return parsed.data;
}

async function main(): Promise<void> {
  const inputPath = resolve(process.argv[2] ?? 'docs/knowledge-base.sections.json');
  const sections = readSections(inputPath);
  const batches = batchSections(sections);
  const ingestion = loadIngestionConfig();
  const client = await connectToLocal(loadWeaviateConfig());

  try {
    const collection = await ensureDocumentChunksCollection(client);
    let processedSections = 0;
    let totalChunks = 0;

    for (const [batchPosition, batch] of batches.entries()) {
      const embeddings = await embedDocumentsChunks(
        batch.map((section) => section.content),
        { apiKey: ingestion.apiKey, model: ingestion.embeddingModel },
      );

      for (const [position, section] of batch.entries()) {
        const chunks = embeddings[position];
        if (chunks === undefined) {
          throw new Error(`Missing embedding for ${section.id}.`);
        }

        const result = await collection.data.insertMany(toWeaviateObjects(section, chunks));
        if (result.hasErrors) {
          const message = Object.values(result.errors)
            .map((error) => error.message)
            .join('; ');
          throw new Error(`Failed to store ${section.id}: ${message}`);
        }

        processedSections += 1;
        totalChunks += chunks.length;
        process.stdout.write(
          `[${batchPosition + 1}/${batches.length}][${processedSections}/${sections.length}] ${section.id}: ${chunks.length} chunks\n`,
        );
      }
    }

    process.stdout.write(
      `Ingested ${processedSections} sections (${totalChunks} chunks) into ${DOCUMENT_CHUNKS_COLLECTION}.\n`,
    );
  } finally {
    await client.close();
  }
}

if (import.meta.main) {
  await main();
}
