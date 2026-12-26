import { describe, expect, it } from 'vitest';
import { maskLangfuseData, startLangfuseTracing } from './langfuse.js';

describe('maskLangfuseData', () => {
  it('redacts email addresses and API-like keys in nested payloads', () => {
    expect(
      maskLangfuseData({
        data: {
          message: 'Contact ops@acme.test about ticket 123.',
          email: 'jane.doe+support@example.com',
          authorization: 'sk-lf-1234567890abcdef1234567890abcdef',
          attempts: 2,
          tags: ['admin@example.com'],
        },
      }),
    ).toEqual({
      message: 'Contact [redacted-email] about ticket 123.',
      email: '[redacted-email]',
      authorization: '[redacted-key]',
      attempts: 2,
      tags: ['[redacted-email]'],
    });
  });

  it('redacts JSON-encoded payloads and leaves non-strings untouched', () => {
    expect(maskLangfuseData({ data: '{"email":"ops@acme.test"}' })).toBe(
      '{"email":"[redacted-email]"}',
    );
    expect(maskLangfuseData({ data: 42 })).toBe(42);
    expect(maskLangfuseData({ data: null })).toBeNull();
  });
});

describe('startLangfuseTracing', () => {
  it('returns a disabled no-op handle when no config is provided', async () => {
    const tracing = startLangfuseTracing(undefined);

    expect(tracing.enabled).toBe(false);
    await expect(tracing.flush()).resolves.toBeUndefined();
    await expect(tracing.shutdown()).resolves.toBeUndefined();
  });
});
