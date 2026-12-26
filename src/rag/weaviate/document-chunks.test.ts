import { describe, expect, it } from 'vitest';
import { toWeaviateObjects, type DocumentSection } from './document-chunks.js';

const section: DocumentSection = {
  id: 'kb-section-00001',
  level: 1,
  heading: 'Knowledge Base',
  content: '# Knowledge Base\n\nFull content.',
};

describe('toWeaviateObjects', () => {
  it('maps chunks to deterministic Weaviate objects with vectors and metadata', () => {
    const chunks = [
      { index: 0, text: 'First chunk', embedding: [0.1, 0.2] },
      { index: 1, text: 'Second chunk', embedding: [0.3, 0.4] },
    ];

    const objects = toWeaviateObjects(section, chunks);

    expect(objects).toHaveLength(2);
    expect(objects[0]).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/),
      properties: {
        sectionId: 'kb-section-00001',
        heading: 'Knowledge Base',
        level: 1,
        chunkIndex: 0,
        content: 'First chunk',
      },
      vectors: [0.1, 0.2],
    });
    expect(objects[1]?.properties?.chunkIndex).toBe(1);
    expect(objects[1]?.id).not.toBe(objects[0]?.id);
    expect(toWeaviateObjects(section, chunks)).toEqual(objects);
  });
});
