import { describe, expect, it } from 'vitest';
import { LOCAL_CORS_ORIGINS, resolveCorsOrigins } from './cors-origin.js';

describe('resolveCorsOrigins', () => {
  it('reflects the request origin when CORS_ORIGINS is unset', () => {
    expect(resolveCorsOrigins(undefined)).toBe(true);
  });

  it('reflects the request origin when CORS_ORIGINS is blank', () => {
    expect(resolveCorsOrigins('')).toBe(true);
    expect(resolveCorsOrigins('  ,  ')).toBe(true);
  });

  it('always includes the local development origins', () => {
    expect(resolveCorsOrigins('https://netcore.saobacdau.net')).toEqual([
      'https://netcore.saobacdau.net',
      ...LOCAL_CORS_ORIGINS,
    ]);
  });

  it('trims, normalizes trailing slashes and deduplicates entries', () => {
    expect(
      resolveCorsOrigins(
        ' https://netcore.saobacdau.net/ , http://localhost:3000 ,, https://netcore.saobacdau.net ',
      ),
    ).toEqual(['https://netcore.saobacdau.net', ...LOCAL_CORS_ORIGINS]);
  });

  it('keeps multiple configured origins in order', () => {
    expect(
      resolveCorsOrigins('https://app.example.test,https://admin.example.test'),
    ).toEqual([
      'https://app.example.test',
      'https://admin.example.test',
      ...LOCAL_CORS_ORIGINS,
    ]);
  });
});
