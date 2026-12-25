import { describe, expect, it } from 'vitest';
import { createCurrentTimeTool } from './current-time-tool.js';

const fixedDate = new Date('2026-12-23T15:04:05.000Z');
const utcOutput = {
  iso: '2026-12-23T15:04:05.000Z',
  timeZone: 'UTC',
  localTime: 'Wednesday, December 23, 2026 at 3:04:05 PM UTC',
};

describe('createCurrentTimeTool', () => {
  it('returns the current time in the requested time zone', () => {
    const tool = createCurrentTimeTool(() => fixedDate);

    expect(tool.execute({ timeZone: 'UTC' })).toEqual(utcOutput);
  });

  it('defaults to UTC when no time zone is provided', () => {
    const tool = createCurrentTimeTool(() => fixedDate);

    expect(tool.execute({})).toEqual(utcOutput);
  });

  it('rejects an unknown time zone', () => {
    const tool = createCurrentTimeTool(() => fixedDate);

    expect(() => tool.execute({ timeZone: 'Mars/Olympus' })).toThrow('Unknown time zone');
  });
});
