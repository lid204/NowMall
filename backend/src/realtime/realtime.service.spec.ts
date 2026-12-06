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
    listPinnedIds: vi.fn(),
    reconcileRoomCache: vi.fn(),
  };
  const redis = {
    addViewer: vi.fn(),
    removeViewer: vi.fn(),
    viewerCount: vi.fn(),
    addPresence: vi.fn(),
    removePresence: vi.fn(),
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

  it('joinRoom watches SCHEDULED without recording presence', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'SCHEDULED' });
    ctx.livestreams.listPinnedIds.mockResolvedValue(['p1']);
    await expect(ctx.service.joinRoom('ls', 'u1')).resolves.toEqual({
      status: 'SCHEDULED',
      watching: false,
      viewerCount: null,
      likeCount: null,
      pinnedProductId: 'p1',
      pinnedProductIds: ['p1'],
    });
    expect(ctx.redis.addViewer).not.toHaveBeenCalled();
  });

  it('joinRoom: LIVE → records presence, reconciles stale cache', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.redis.addViewer.mockResolvedValue(3);
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.redis.getRoomState.mockResolvedValueOnce({ status: null, pinnedProductIds: null }).mockResolvedValueOnce({
      status: 'LIVE',
      likeCount: 7,
      pinnedProductId: null,
      pinnedProductIds: [],
    });
    const out = await ctx.service.joinRoom('ls', 'u1');
    expect(ctx.redis.addViewer).toHaveBeenCalledWith('ls', 'u1');
    expect(ctx.livestreams.reconcileRoomCache).toHaveBeenCalledWith('ls');
    expect(out).toEqual({
      status: 'LIVE',
      watching: true,
      viewerCount: 3,
      likeCount: 7,
      pinnedProductId: null,
      pinnedProductIds: [],
    });
  });

  it('sendComment: 6th message in 10s rejected (rate-limit)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.redis.incrRateLimit.mockResolvedValue(6);
    await expect(ctx.service.sendComment('ls', USER, 'spam')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(ctx.livestreams.addComment).not.toHaveBeenCalled();
  });

  it('sendComment: Redis down → fail-closed reject', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.redis.incrRateLimit.mockResolvedValue(null);
    await expect(ctx.service.sendComment('ls', USER, 'hi')).rejects.toMatchObject({
      code: 'RATE_LIMIT_UNAVAILABLE',
    });
    expect(ctx.livestreams.addComment).not.toHaveBeenCalled();
  });

  it('sendComment: persistence failure → throws, no broadcast payload', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.redis.incrRateLimit.mockResolvedValue(1);
    ctx.livestreams.addComment.mockRejectedValue(new Error('db down'));
    await expect(ctx.service.sendComment('ls', USER, 'hi')).rejects.toThrow('db down');
  });

  it('like: Redis INCR miss → falls back to MySQL count + repair', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.livestreams.likeLivestream.mockResolvedValue({ alreadyLiked: false });
    ctx.redis.incrLikeCount.mockResolvedValue(null);
    ctx.livestreams.countLikes.mockResolvedValue(12);
    const out = await ctx.service.like('ls', 'u1');
    expect(out.likeCount).toBe(12);
    expect(ctx.redis.setLikeCount).toHaveBeenCalledWith('ls', 12);
  });

  it('like: alreadyLiked skips Redis INCR and still reconciles', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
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

    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls2', type: 'SUPER', shopId: null, status: 'LIVE' });
    ctx.livestreams.pinProduct.mockResolvedValue({ productId: 'p1', product: { id: 'p1' } });
    ctx.livestreams.listPinnedIds.mockResolvedValue(['p1']);
    const out = await ctx.service.pinProduct('ls2', 'p1', admin);
    expect(out.productId).toBe('p1');
    expect(out.pinnedProductIds).toEqual(['p1']);
  });

  it('unlike: never-liked reconciles count without DECR below floor', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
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

  it('joinRoom returns singular + multi-pin room state (Phase D2)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.redis.addViewer.mockResolvedValue(2);
    ctx.redis.getRoomState.mockResolvedValueOnce({
      status: 'LIVE',
      pinnedProductId: 'p42',
      pinnedProductIds: ['p42', 'p43'],
      likeCount: 3,
    });
    const out = await ctx.service.joinRoom('ls', 'u1');
    expect(out).toEqual({
      status: 'LIVE',
      watching: true,
      viewerCount: 2,
      likeCount: 3,
      pinnedProductId: 'p42',
      pinnedProductIds: ['p42', 'p43'],
    });
  });

  it('joinRoom reconciles stale cache and reads pinned ids (Phase D2)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.redis.addViewer.mockResolvedValue(1);
    ctx.redis.getRoomState
      .mockResolvedValueOnce({ status: null, pinnedProductId: null, pinnedProductIds: null, likeCount: null })
      .mockResolvedValueOnce({ status: 'LIVE', pinnedProductId: 'p7', pinnedProductIds: ['p7'], likeCount: 9 });
    const out = await ctx.service.joinRoom('ls', 'u1');
    expect(ctx.livestreams.reconcileRoomCache).toHaveBeenCalledWith('ls');
    expect(out.pinnedProductId).toBe('p7');
    expect(out.pinnedProductIds).toEqual(['p7']);
  });

  it('joinRoom reconciles when the pinned list is missing (cache predates multi-pin)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.redis.addViewer.mockResolvedValue(1);
    ctx.redis.getRoomState
      .mockResolvedValueOnce({ status: 'LIVE', pinnedProductId: 'p1', pinnedProductIds: null, likeCount: 4 })
      .mockResolvedValueOnce({ status: 'LIVE', pinnedProductId: 'p1', pinnedProductIds: ['p1'], likeCount: 4 });
    const out = await ctx.service.joinRoom('ls', 'u1');
    expect(ctx.livestreams.reconcileRoomCache).toHaveBeenCalledWith('ls');
    expect(out.pinnedProductIds).toEqual(['p1']);
  });

  it('joinRoom on ENDED returns final status without joining presence', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'ENDED' });
    ctx.livestreams.listPinnedIds.mockResolvedValue([]);
    await expect(ctx.service.joinRoom('ls', 'u1')).resolves.toEqual({
      status: 'ENDED',
      watching: false,
      viewerCount: null,
      likeCount: null,
      pinnedProductId: null,
      pinnedProductIds: [],
    });
    expect(ctx.redis.addViewer).not.toHaveBeenCalled();
  });

  // Phase D1 gates
  it('sendComment rejects ENDED (Phase D1)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'ENDED' });
    await expect(ctx.service.sendComment('ls', { userId: 'u1', email: '', role: 'USER' } as never, 'hi')).rejects.toMatchObject({ code: 'NOT_LIVE' });
    expect(ctx.redis.incrRateLimit).not.toHaveBeenCalled();
  });
  it('like rejects ENDED (Phase D1)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'ENDED' });
    await expect(ctx.service.like('ls', 'u1')).rejects.toMatchObject({ code: 'NOT_LIVE' });
    expect(ctx.livestreams.likeLivestream).not.toHaveBeenCalled();
  });
  it('unlike rejects ENDED (Phase D1)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'ENDED' });
    await expect(ctx.service.unlike('ls', 'u1')).rejects.toMatchObject({ code: 'NOT_LIVE' });
    expect(ctx.livestreams.unlikeLivestream).not.toHaveBeenCalled();
  });
  it('pinProduct rejects ENDED (Phase D1)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', type: 'SHOP', shopId: 'shopA', status: 'ENDED' });
    ctx.shops.requireShopByOwnerId.mockResolvedValue({ id: 'shopA' });
    await expect(ctx.service.pinProduct('ls', 'p1', { userId: 'seller1', email: '', role: 'SELLER' } as never)).rejects.toMatchObject({ code: 'NOT_LIVE' });
    expect(ctx.livestreams.pinProduct).not.toHaveBeenCalled();
  });
  it('unpinProduct rejects ENDED (Phase D1)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', type: 'SHOP', shopId: 'shopA', status: 'ENDED' });
    ctx.shops.requireShopByOwnerId.mockResolvedValue({ id: 'shopA' });
    await expect(ctx.service.unpinProduct('ls', { userId: 'seller1', email: '', role: 'SELLER' } as never)).rejects.toMatchObject({ code: 'NOT_LIVE' });
    expect(ctx.livestreams.unpinProduct).not.toHaveBeenCalled();
  });

  // Phase D3 multi-tab (atomic presence — F4)
  it('joinRoom with socketId uses atomic addPresence (unique-user SCARD)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', status: 'LIVE' });
    ctx.redis.addPresence.mockResolvedValue(3);
    ctx.redis.getRoomState.mockResolvedValue({ status: 'LIVE', likeCount: 0, pinnedProductId: null, pinnedProductIds: [] });
    const out = await ctx.service.joinRoom('ls', 'u1', 'sockA');
    expect(ctx.redis.addPresence).toHaveBeenCalledWith('ls', 'u1', 'sockA');
    expect(ctx.redis.addViewer).not.toHaveBeenCalled();
    expect(out.viewerCount).toBe(3);
  });
  it('leaveRoom with socketId keeps viewer when another tab remains (Phase D3)', async () => {
    ctx.redis.removePresence.mockResolvedValue(5);
    const out = await ctx.service.leaveRoom('ls', 'u1', 'sockA');
    expect(ctx.redis.removePresence).toHaveBeenCalledWith('ls', 'u1', 'sockA');
    expect(ctx.redis.removeViewer).not.toHaveBeenCalled();
    expect(out).toBe(5);
  });
  it('leaveRoom with socketId removes viewer when last socket leaves (Phase D3)', async () => {
    // removePresence atomically SREMs the userId from the viewer SET when the
    // per-user socket SET empties, returning the new room SCARD (4).
    ctx.redis.removePresence.mockResolvedValue(4);
    const out = await ctx.service.leaveRoom('ls', 'u1', 'sockA');
    expect(ctx.redis.removePresence).toHaveBeenCalledWith('ls', 'u1', 'sockA');
    expect(ctx.redis.removeViewer).not.toHaveBeenCalled();
    expect(out).toBe(4);
  });
  it('leaveRoom without socketId uses old single-tab behaviour (Phase D3)', async () => {
    ctx.redis.removeViewer.mockResolvedValue(3);
    const out = await ctx.service.leaveRoom('ls', 'u1');
    expect(ctx.redis.removePresence).not.toHaveBeenCalled();
    expect(ctx.redis.removeViewer).toHaveBeenCalledWith('ls', 'u1');
    expect(out).toBe(3);
  });

  it('RealtimeError carries code for filter mapping', () => {
    const err = new RealtimeError('RATE_LIMITED', 'slow down');
    expect(err.code).toBe('RATE_LIMITED');
    expect(err).toBeInstanceOf(Error);
  });
});

describe('RealtimeService (Phase D4 — roles & scope)', () => {
  let ctx: Ctx;
  beforeEach(() => {
    ctx = makeDeps();
    vi.clearAllMocks();
  });

  const ADMIN = { userId: 'a1', email: 'a@x.local', role: 'ADMIN' };

  it('USER cannot pin/unpin on a SHOP livestream', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', type: 'SHOP', shopId: 'shopA', status: 'LIVE' });
    await expect(ctx.service.pinProduct('ls', 'p1', USER)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ctx.service.unpinProduct('ls', USER)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(ctx.livestreams.pinProduct).not.toHaveBeenCalled();
    expect(ctx.livestreams.unpinProduct).not.toHaveBeenCalled();
  });

  it('USER cannot pin/unpin on a SUPER livestream (admin-only)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', type: 'SUPER', shopId: null, status: 'LIVE' });
    await expect(ctx.service.pinProduct('ls', 'p1', USER)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ctx.service.unpinProduct('ls', USER)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('SELLER cannot moderate a SUPER livestream', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', type: 'SUPER', shopId: null, status: 'LIVE' });
    await expect(ctx.service.pinProduct('ls', 'p1', SELLER)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ctx.service.unpinProduct('ls', SELLER)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('SELLER pinned by another shop → ForbiddenException (cross-shop)', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', type: 'SHOP', shopId: 'shopA', status: 'LIVE' });
    ctx.shops.requireShopByOwnerId.mockResolvedValue({ id: 'shopB' });
    await expect(ctx.service.pinProduct('ls', 'p1', SELLER)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(ctx.service.unpinProduct('ls', SELLER)).rejects.toBeInstanceOf(ForbiddenException);
    expect(ctx.livestreams.pinProduct).not.toHaveBeenCalled();
    expect(ctx.livestreams.unpinProduct).not.toHaveBeenCalled();
  });

  it('SELLER owns the shop → pin/unpin allowed when LIVE', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', type: 'SHOP', shopId: 'shopA', status: 'LIVE' });
    ctx.shops.requireShopByOwnerId.mockResolvedValue({ id: 'shopA' });
    ctx.livestreams.pinProduct.mockResolvedValue({ productId: 'p1', product: { id: 'p1' } });
    ctx.livestreams.listPinnedIds.mockResolvedValue(['p1']);
    const out = await ctx.service.pinProduct('ls', 'p1', SELLER);
    expect(out.productId).toBe('p1');
    expect(out.pinnedProductIds).toEqual(['p1']);

    // Per-product unpin forwards the productId; room-wide clear omits it.
    ctx.livestreams.unpinProduct.mockResolvedValue(['p1']);
    await expect(ctx.service.unpinProduct('ls', SELLER, 'p1')).resolves.toEqual({ pinnedProductIds: ['p1'] });
    expect(ctx.livestreams.unpinProduct).toHaveBeenLastCalledWith('ls', 'p1');

    ctx.livestreams.unpinProduct.mockResolvedValue([]);
    await expect(ctx.service.unpinProduct('ls', SELLER)).resolves.toEqual({ pinnedProductIds: [] });
    expect(ctx.livestreams.unpinProduct).toHaveBeenLastCalledWith('ls', undefined);
  });

  it('ADMIN can moderate SUPER but not a SHOP livestream', async () => {
    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls', type: 'SUPER', shopId: null, status: 'LIVE' });
    ctx.livestreams.unpinProduct.mockResolvedValue([]);
    await expect(ctx.service.unpinProduct('ls', ADMIN)).resolves.toEqual({ pinnedProductIds: [] });

    ctx.livestreams.requireLivestream.mockResolvedValue({ id: 'ls2', type: 'SHOP', shopId: 'shopA', status: 'LIVE' });
    await expect(ctx.service.unpinProduct('ls2', ADMIN)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(ctx.shops.requireShopByOwnerId).not.toHaveBeenCalled();
  });
});
