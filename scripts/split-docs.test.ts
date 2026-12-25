import { describe, expect, it } from 'vitest';
import { splitSections } from './split-docs.js';

describe('splitSections', () => {
  it('splits only at level-1 headings and ignores headings inside code fences', () => {
    const markdown = [
      '# Document',
      '',
      'Intro.',
      '',
      '## Usage',
      '',
      '```ts',
      '# not a heading',
      'const value = 1;',
      '```',
      '',
      '### Details',
      '',
      'More details.',
      '',
      '# Next document',
      '',
      'End.',
    ].join('\n');

    const sections = splitSections(markdown);

    expect(sections.map(({ level, heading }) => [level, heading])).toEqual([
      [1, 'Document'],
      [1, 'Next document'],
    ]);
    expect(sections[0]?.content).toContain('## Usage');
    expect(sections[0]?.content).toContain('### Details');
    expect(sections[0]?.content).toContain('# not a heading');
    expect(sections[0]?.content).toContain('const value = 1;');
    expect(sections[1]?.content).toBe('# Next document\n\nEnd.');
    expect(sections[0]?.id).toBe('kb-section-00001');
  });

  it('keeps preamble content before the first heading', () => {
    const sections = splitSections('Preamble text.\n\n# Title\n\nBody.');

    expect(sections).toHaveLength(2);
    expect(sections[0]).toMatchObject({ level: 0, heading: '', content: 'Preamble text.' });
    expect(sections[1]).toMatchObject({ level: 1, heading: 'Title', content: '# Title\n\nBody.' });
  });
});
