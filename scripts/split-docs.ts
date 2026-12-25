import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface DocumentSection {
  readonly id: string;
  readonly level: number;
  readonly heading: string;
  readonly content: string;
}

interface RawSection {
  readonly level: number;
  readonly heading: string;
  readonly lines: string[];
}

interface Fence {
  readonly char: '`' | '~';
  readonly length: number;
}

function openFence(line: string): Fence | null {
  const match = /^ {0,3}(`{3,}|~{3,})/.exec(line);
  if (!match?.[1]) {
    return null;
  }
  return { char: match[1][0] === '~' ? '~' : '`', length: match[1].length };
}

function closesFence(line: string, fence: Fence): boolean {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  if (!match?.[1]) {
    return false;
  }
  return match[1][0] === fence.char && match[1].length >= fence.length;
}

function parseHeading(line: string): string | null {
  const match = /^#[ \t]+(.+?)[ \t]*$/.exec(line);
  return match?.[1] ?? null;
}

export function splitSections(markdown: string): DocumentSection[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const rawSections: RawSection[] = [];
  let current: RawSection = { level: 0, heading: '', lines: [] };
  let fence: Fence | null = null;

  const flush = () => {
    const content = current.lines.join('\n').trim();
    if (content.length > 0) {
      rawSections.push({ ...current, lines: [content] });
    }
  };

  for (const line of lines) {
    let heading: string | null = null;

    if (fence) {
      if (closesFence(line, fence)) {
        fence = null;
      }
    } else {
      const opened = openFence(line);
      if (opened) {
        fence = opened;
      } else {
        heading = parseHeading(line);
      }
    }

    if (heading) {
      flush();
      current = { level: 1, heading, lines: [line] };
    } else {
      current.lines.push(line);
    }
  }
  flush();

  return rawSections.map((section, index) => ({
    id: `kb-section-${String(index + 1).padStart(5, '0')}`,
    level: section.level,
    heading: section.heading,
    content: section.lines[0] ?? '',
  }));
}

function main(): void {
  const inputPath = resolve(process.argv[2] ?? 'docs/knowledge-base.md');
  const outputPath = resolve(process.argv[3] ?? 'docs/knowledge-base.sections.json');
  const sections = splitSections(readFileSync(inputPath, 'utf8'));

  writeFileSync(outputPath, `${JSON.stringify(sections, null, 2)}\n`, 'utf8');
  process.stdout.write(`Wrote ${sections.length} sections to ${outputPath}.\n`);
}

if (import.meta.main) {
  main();
}
