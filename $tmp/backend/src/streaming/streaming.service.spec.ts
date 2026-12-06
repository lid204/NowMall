import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamingService } from './streaming.service.js';

/**
 * Phase 13 — stream-key authorisation.
 *
 * Stream keys are HMAC-derived (not stored, no migration). These tests pin the
 * security invariants:
 *   1. a valid key authorises only a LIVE livestream,
 *   2. keys are per-session (no cross-livestream reuse),
 *   3. wrong / malformed keys, unknown ids, and non-LIVE streams are rejected,
 *   4. the service refuses to derive keys without a configured secret.
 *
 * Publish uses RTMP query args: the stream name is the livestream id and the
 * key travels as `?key=…`. The stream name and key therefore never share a
 * delimiter — a planted '.' in a name cannot be mistaken for the boundary.
 */

const SECRET = 'test-stream-key-secret-that-is-long-enough';

function makePrisma() {
  return {
    livestream: { findUnique: vi.fn() },
  };
}

function setup() {
  const prisma = makePrisma();
  const service = new StreamingService(prisma as never);
  return { prisma, service };
}

describe('StreamingService — key derivation', () => {
  let ctx: ReturnType<typeof setup>;

  beforeEach(() => {
    ctx = setup();
    vi.stubEnv('STREAM_KEY_SECRET', SECRET);
  });

  it('derives a stable, non-trivial key per livestream', () => {
    const a = ctx.service.deriveStreamKey('cm123abc');
    const b = ctx.service.deriveStreamKey('cm123abc');
    expect(a).toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(32);
    expect(a).not.toContain('cm123abc');
  });

  it('derives different keys for different livestreams', () => {
    expect(ctx.service.deriveStreamKey('cm123abc')).not.toBe(ctx.service.deriveStreamKey('cm456def'));
  });

  it('rotating the secret invalidates previously derived keys', () => {
    const before = ctx.service.deriveStreamKey('cm123abc');
    vi.stubEnv('STREAM_KEY_SECRET', 'a-completely-different-secret-value-00');
    expect(ctx.service.deriveStreamKey('cm123abc')).not.toBe(before);
  });

  it('refuses to derive without a configured secret', () => {
    vi.stubEnv('STREAM_KEY_SECRET', '');
    expect(() => ctx.service.deriveStreamKey('cm123abc')).toThrow();
    expect(ctx.service.isConfigured()).toBe(false);
  });
});

describe('StreamingService — authorizePublish', () => {
  let ctx: ReturnType<typeof setup>;

  beforeEach(() => {
    ctx = setup();
    vi.stubEnv('STREAM_KEY_SECRET', SECRET);
  });

  it('authorises a valid key on a LIVE livestream', async () => {
    const key = ctx.service.deriveStreamKey('cm123abc');
    ctx.prisma.livestream.findUnique.mockResolvedValue({ id: 'cm123abc', status: 'LIVE' });
    await expect(ctx.service.authorizePublish('cm123abc', `key=${key}`)).resolves.toEqual({
      livestreamId: 'cm123abc',
    });
  });

  it('rejects a key presented for the wrong livestream', async () => {
    const keyForOther = ctx.service.deriveStreamKey('cm999zzz');
    await expect(ctx.service.authorizePublish('cm123abc', `key=${keyForOther}`)).rejects.toThrow();
    expect(ctx.prisma.livestream.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a tampered key', async () => {
    const key = ctx.service.deriveStreamKey('cm123abc');
    const tampered = `${key.slice(0, -1)}${key.endsWith('A') ? 'B' : 'A'}`;
    await expect(ctx.service.authorizePublish('cm123abc', `key=${tampered}`)).rejects.toThrow();
    expect(ctx.prisma.livestream.findUnique).not.toHaveBeenCalled();
  });

  it('rejects missing or malformed args', async () => {
    for (const args of ['', '?', 'key=', 'wrong=abc', '?wrong=abc']) {
      await expect(ctx.service.authorizePublish('cm123abc', args)).rejects.toThrow();
    }
    expect(ctx.prisma.livestream.findUnique).not.toHaveBeenCalled();
  });

  it('rejects malformed stream names', async () => {
    const key = ctx.service.deriveStreamKey('cm123abc');
    for (const name of ['', 'cm 123', 'cm.123']) {
      await expect(ctx.service.authorizePublish(name, `key=${key}`)).rejects.toThrow();
    }
    expect(ctx.prisma.livestream.findUnique).not.toHaveBeenCalled();
  });

  it('rejects an unknown livestream', async () => {
    const key = ctx.service.deriveStreamKey('cm000nope');
    ctx.prisma.livestream.findUnique.mockResolvedValue(null);
    await expect(ctx.service.authorizePublish('cm000nope', `key=${key}`)).rejects.toThrow();
  });

  it('rejects publish to SCHEDULED and ENDED livestreams', async () => {
    const key = ctx.service.deriveStreamKey('cm123abc');
    for (const status of ['SCHEDULED', 'ENDED']) {
      ctx.prisma.livestream.findUnique.mockResolvedValue({ id: 'cm123abc', status });
      await expect(ctx.service.authorizePublish('cm123abc', `key=${key}`)).rejects.toThrow();
    }
  });
});