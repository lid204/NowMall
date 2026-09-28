import { ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RealtimeError } from './realtime-error.js';
import { RealtimeService } from './realtime.service.js';

function makeDeps() {
  const livestreams = {
    requireLivestream: vi.fn(),
    addComment: vi.fn(),
    likeLivestream: vi.fn(),
    unlikeLivestream: vi.fn(),
    countLikes: vi.fn(),
    pinProduct: vi.fn(),
    unpinProduct: vi.fn(),
    reconcileRoomCache: vi.fn(),
  };
  const redis = {
    addViewer: vi.fn(),
    removeViewer: vi.fn(),
    getRoomState: vi.fn(),
    incrRateLimit: vi.fn(),
    incrLikeCount: vi.fn(),
    decrLikeCount: vi.fn(),
    setLikeCount: vi.fn(),
    setRoomState: vi.fn(),
  };
  const shops = { requireShopByOwnerId: vi.fn() };
  const service = new RealtimeService(livestreams as never, redis as never, shops as never);
  return { livestreams, redis, shops, service };
}

type Ctx = ReturnType<typeof makeDeps>;

const USER = { userId: 'u1', email: 'u@x.local', role: 'USER' };
const SELLER = { userId: 'seller1', email: 's@x.local', role: 'SELLER' };

describe('RealtimeService', () => {
  let ctx: Ctx;
  beforeEach(() => {
    ctx = makeDeps();
    vi.clearAllMocks();
  });

  it('joinRoom rejects SCHEDULED (no presence recorded)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'SCHEDULED' });
    await expect(ctx.service.joinRoom('ls', 'u1')).rejects.toMatchObject({ code: 'NOT_LIVE' });
    expect(ctx.redis.addViewer).not.toHaveBeenCalled();
  });

  it('joinRoom: LIVE → records presence, reconciles stale cache', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.redis.addViewer.mockResolvedValue(3);
    ctx.redis.getRoomState.mockResolvedValueOnce({ status: null }).mockResolvedValueOnce({
      status: 'LIVE',
      likeCount: 7,
    });
    const out = await ctx.service.joinRoom('ls', 'u1');
    expect(ctx.redis.addViewer).toHaveBeenCalledWith('ls', 'u1');
    expect(ctx.livestreams.reconcileRoomCache).toHaveBeenCalledWith('ls');
    expect(out).toEqual({ viewerCount: 3, likeCount: 7 });
  });

  it('sendComment: 6th message in 10s rejected (rate-limit)', async () => {
    ctx.redis.incrRateLimit.mockResolvedValue(6);
    await expect(ctx.service.sendComment('ls', USER, 'spam')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(ctx.livestreams.addComment).not.toHaveBeenCalled();
  });

  it('sendComment: Redis down → fail-closed reject', async () => {
    ctx.redis.incrRateLimit.mockResolvedValue(null);
    await expect(ctx.service.sendComment('ls', USER, 'hi')).rejects.toMatchObject({
      code: 'RATE_LIMIT_UNAVAILABLE',
    });
    expect(ctx.livestreams.addComment).not.toHaveBeenCalled();
  });

  it('sendComment: persistence failure → throws, no broadcast payload', async () => {
    ctx.redis.incrRateLimit.mockResolvedValue(1);
    ctx.livestreams.addComment.mockRejectedValue(new Error('db down'));
    await expect(ctx.service.sendComment('ls', USER, 'hi')).rejects.toThrow('db down');
  });

  it('like: Redis INCR miss → falls back to MySQL count + repair', async () => {
    ctx.livestreams.likeLivestream.mockResolvedValue({ alreadyLiked: false });
    ctx.redis.incrLikeCount.mockResolvedValue(null);
    ctx.livestreams.countLikes.mockResolvedValue(12);
    const out = await ctx.service.like('ls', 'u1');
    expect(out.likeCount).toBe(12);
    expect(ctx.redis.setLikeCount).toHaveBeenCalledWith('ls', 12);
  });

  it('like: alreadyLiked skips Redis INCR and still reconciles', async () => {
    ctx.livestreams.likeLivestream.mockResolvedValue({ alreadyLiked: true });
    ctx.livestreams.countLikes.mockResolvedValue(12);
    const out = await ctx.service.like('ls', 'u1');
    expect(ctx.redis.incrLikeCount).not.toHaveBeenCalled();
    expect(out).toEqual({ likeCount: 12, alreadyLiked: true });
  });

  it('pinProduct: cross-shop seller forbidden (ownership via requireShopByOwnerId)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({
      id: 'ls',
      type: 'SHOP',
      shopId: 'shopA',
    });
    ctx.shops.requireShopByOwnerId.mockResolvedValue({ id: 'shopB' });
    await expect(ctx.service.pinProduct('ls', 'p1', SELLER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(ctx.livestreams.pinProduct).not.toHaveBeenCalled();
  });

  it('pinProduct: non-seller forbidden on SHOP stream', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({
      id: 'ls',
      type: 'SHOP',
      shopId: 'shopA',
    });
    await expect(ctx.service.pinProduct('ls', 'p1', USER)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('pinProduct: admin forbidden on SHOP, allowed on SUPER', async () => {
    const admin = { userId: 'a1', email: 'a@x.local', role: 'ADMIN' };
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', type: 'SHOP', shopId: 's' });
    await expect(ctx.service.pinProduct('ls', 'p1', admin)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls2', type: 'SUPER', shopId: null });
    ctx.livestreams.pinProduct.mockResolvedValue({ productId: 'p1', product: { id: 'p1' } });
    const out = await ctx.service.pinProduct('ls2', 'p1', admin);
    expect(out.productId).toBe('p1');
  });

  it('unlike: never-liked reconciles count without DECR below floor', async () => {
    ctx.livestreams.unlikeLivestream.mockResolvedValue({ wasLiked: false });
    ctx.livestreams.countLikes.mockResolvedValue(0);
    const out = await ctx.service.unlike('ls', 'u1');
    expect(ctx.redis.decrLikeCount).not.toHaveBeenCalled();
    expect(out.likeCount).toBe(0);
  });

  it('leaveRoom delegates to Redis SREM', async () => {
    ctx.redis.removeViewer.mockResolvedValue(2);
    expect(await ctx.service.leaveRoom('ls', 'u1')).toBe(2);
    expect(ctx.redis.removeViewer).toHaveBeenCalledWith('ls', 'u1');
  });

  it('RealtimeError carries code for filter mapping', () => {
    const err = new RealtimeError('RATE_LIMITED', 'slow down');
    expect(err.code).toBe('RATE_LIMITED');
    expect(err).toBeInstanceOf(Error);
  });
});
