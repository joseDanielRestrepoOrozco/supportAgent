import { describe, expect, it } from 'vitest';
import { batchSections } from './ingest-docs.js';
import type { DocumentSection } from '../src/infrastructure/weaviate/document-chunks.js';

function section(id: string, content: string): DocumentSection {
  return { id, level: 1, heading: id, content };
}

describe('batchSections', () => {
  it('groups sections up to the character budget and keeps oversized sections alone', () => {
    const sections = [
      section('a', '1234'),
      section('b', '5678'),
      section('c', '123456789'),
      section('d', '1'),
    ];

    const batches = batchSections(sections, 8);

    expect(batches.map((batch) => batch.map(({ id }) => id))).toEqual([['a', 'b'], ['c'], ['d']]);
    expect(batchSections(sections, 13).map((batch) => batch.map(({ id }) => id))).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });
});
