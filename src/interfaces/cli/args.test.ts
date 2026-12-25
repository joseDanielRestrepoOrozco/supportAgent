import { describe, expect, it } from 'vitest';
import { CliUsageError, parseCliArgs } from './args.js';

describe('parseCliArgs', () => {
  it('joins positional arguments into a prompt', () => {
    expect(parseCliArgs(['What', 'time', 'is', 'it?'])).toEqual({
      kind: 'run',
      prompt: 'What time is it?',
    });
  });

  it('returns help when requested', () => {
    expect(parseCliArgs(['--help'])).toEqual({ kind: 'help' });
    expect(parseCliArgs(['-h'])).toEqual({ kind: 'help' });
  });

  it('ignores a leading argument separator', () => {
    expect(parseCliArgs(['--', 'hello'])).toEqual({ kind: 'run', prompt: 'hello' });
    expect(parseCliArgs(['--', '--help'])).toEqual({ kind: 'help' });
  });

  it('throws when the prompt is missing', () => {
    expect(() => parseCliArgs([])).toThrow(CliUsageError);
    expect(() => parseCliArgs(['   '])).toThrow('Prompt is required.');
  });
});
