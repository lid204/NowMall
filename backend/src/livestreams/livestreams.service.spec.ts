import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LivestreamsService } from './livestreams.service.js';

function makePrisma() {
  return {
    livestream: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    livestreamComment: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    livestreamLike: {
      findUnique: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    livestreamProduct: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    product: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  };
}

function makeRedis() {
  return {
    setRoomState: vi.fn(),
    setLikeCount: vi.fn(),
    expireStreamKeys: vi.fn(),
  };
}

function makeNotifications() {
  return {
    createGlobalPromo: vi.fn().mockResolvedValue({
      id: 'notification1',
      type: 'PROMO',
      link: '/livestreams/ls1',
      createdAt: new Date(),
    }),
  };
}

function makeUserEvents() {
  return {
    notificationEvent: vi.fn().mockReturnValue({
      notificationId: 'notification1',
      notificationType: 'PROMO',
      link: '/livestreams/ls1',
      occurredAt: new Date().toISOString(),
    }),
    publishRoleNotification: vi.fn(),
  };
}

function makeStatusPublisher() {
  return { publish: vi.fn() };
}

type Ctx = {
  prisma: ReturnType<typeof makePrisma>;
  redis: ReturnType<typeof makeRedis>;
  notifications: ReturnType<typeof makeNotifications>;
  userEvents: ReturnType<typeof makeUserEvents>;
  statusPublisher: ReturnType<typeof makeStatusPublisher>;
  service: LivestreamsService;
};

function setup(): Ctx {
  const prisma = makePrisma();
  const redis = makeRedis();
  const notifications = makeNotifications();
  const userEvents = makeUserEvents();
  const statusPublisher = makeStatusPublisher();
  prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
  const service = new LivestreamsService(
    prisma as never,
    redis as never,
    notifications as never,
    userEvents as never,
    statusPublisher as never,
  );
  return { prisma, redis, notifications, userEvents, statusPublisher, service };
}

const LIVE = { id: 'ls1', status: 'LIVE', type: 'SHOP', shopId: 'shop1' };

describe('LivestreamsService', () => {
  let ctx: Ctx;
  beforeEach(() => {
    ctx = setup();
    vi.clearAllMocks();
  });

  it('createShopLivestream persists a SCHEDULED SHOP stream', async () => {
    ctx.prisma.livestream.create.mockResolvedValue({ id: 'x', status: 'SCHEDULED' });
    const row = await ctx.service.createShopLivestream('shop1', 'seller1', { title: 'Sale' });
    expect(ctx.prisma.livestream.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'SHOP', shopId: 'shop1', status: 'SCHEDULED' }),
      }),
    );
    expect(row).toEqual({ id: 'x', status: 'SCHEDULED' });
  });

  it('createSuperLivestream persists with shopId null', async () => {
    ctx.prisma.livestream.create.mockResolvedValue({ id: 's', type: 'SUPER' });
    await ctx.service.createSuperLivestream('admin1', { title: 'Mega' });
    expect(ctx.prisma.livestream.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ type: 'SUPER', shopId: null }) }),
    );
  });

  it('start: SCHEDULED → LIVE OK', async () => {
    const startedAt = new Date('2026-12-06T10:00:00.000Z');
    ctx.prisma.livestream.findUnique.mockResolvedValue({ ...LIVE, status: 'SCHEDULED' });
    ctx.prisma.livestream.findUniqueOrThrow.mockResolvedValue({
      ...LIVE,
      status: 'LIVE',
      title: 'Sale',
      startedAt,
    });
    const out = await ctx.service.startLivestream('ls1', 'u1');
    expect(out.status).toBe('LIVE');
    expect(ctx.prisma.livestream.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'LIVE' }) }),
    );
    expect(ctx.notifications.createGlobalPromo).toHaveBeenCalledWith(
      'Livestream vừa bắt đầu',
      'Sale',
      '/livestreams/ls1',
      ctx.prisma,
      'BUYER_AND_SELLER',
    );
    expect(ctx.userEvents.publishRoleNotification).toHaveBeenCalledWith(
      ['USER', 'SELLER'],
      expect.objectContaining({ notificationId: 'notification1' }),
    );
    expect(ctx.statusPublisher.publish).toHaveBeenCalledWith({
      livestreamId: 'ls1',
      status: 'LIVE',
      startedAt: startedAt.toISOString(),
      endedAt: null,
    });
    expect(ctx.statusPublisher.publish.mock.invocationCallOrder[0]).toBeGreaterThan(
      ctx.prisma.$transaction.mock.invocationCallOrder[0],
    );
  });

  it('start twice rejected (LIVE → LIVE invalid) and publishes nothing', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(LIVE);
    await expect(ctx.service.startLivestream('ls1', 'u1')).rejects.toThrow(/Cannot start/);
    expect(ctx.prisma.livestream.update).not.toHaveBeenCalled();
    expect(ctx.statusPublisher.publish).not.toHaveBeenCalled();
  });

  it('start transaction race rejection publishes nothing', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue({ ...LIVE, status: 'SCHEDULED' });
    ctx.prisma.livestream.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(ctx.service.startLivestream('ls1', 'u1')).rejects.toThrow(/status changed/);
    expect(ctx.statusPublisher.publish).not.toHaveBeenCalled();
  });

  it('end: LIVE → ENDED OK and invalid jump rejected (SCHEDULED → ENDED)', async () => {
    const startedAt = new Date('2026-12-06T10:00:00.000Z');
    const endedAt = new Date('2026-12-06T11:00:00.000Z');
    ctx.prisma.livestream.findUnique.mockResolvedValue(LIVE);
    ctx.prisma.livestream.findUniqueOrThrow.mockResolvedValue({
      ...LIVE,
      status: 'ENDED',
      startedAt,
      endedAt,
    });
    const out = await ctx.service.endLivestream('ls1', 'u1');
    expect(out.status).toBe('ENDED');
    expect(ctx.prisma.livestream.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ls1', status: 'LIVE' } }),
    );
    expect(ctx.statusPublisher.publish).toHaveBeenCalledWith({
      livestreamId: 'ls1',
      status: 'ENDED',
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
    });
    expect(ctx.statusPublisher.publish.mock.invocationCallOrder[0]).toBeGreaterThan(
      ctx.prisma.$transaction.mock.invocationCallOrder[0],
    );

    ctx.statusPublisher.publish.mockClear();
    ctx.prisma.livestream.findUnique.mockResolvedValue({ ...LIVE, status: 'SCHEDULED' });
    await expect(ctx.service.endLivestream('ls1', 'u1')).rejects.toThrow(/Cannot end/);
    expect(ctx.statusPublisher.publish).not.toHaveBeenCalled();
  });

  it('end transaction race rejection publishes nothing', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(LIVE);
    ctx.prisma.livestream.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(ctx.service.endLivestream('ls1', 'u1')).rejects.toThrow(/status changed/);
    expect(ctx.statusPublisher.publish).not.toHaveBeenCalled();
  });

  it('requireLivestream throws NotFound when missing', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(null);
    await expect(ctx.service.requireLivestream('nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('addComment persists; rejects parentId from another livestream', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(LIVE);
    ctx.prisma.livestreamComment.create.mockResolvedValue({ id: 'c1' });
    const c = await ctx.service.addComment('ls1', 'u9', 'hello');
    expect(c).toEqual({ id: 'c1' });

    ctx.prisma.livestreamComment.findUnique.mockResolvedValue({ id: 'p', livestreamId: 'other' });
    await expect(ctx.service.addComment('ls1', 'u9', 'r', 'p')).rejects.toThrow(/same livestream/);
    expect(ctx.prisma.livestreamComment.create).toHaveBeenCalledTimes(1);
  });

  it('like is idempotent: existing like short-circuits, P2002 race returns liked', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(LIVE);
    ctx.prisma.livestreamLike.findUnique.mockResolvedValue({ id: 'l1' });
    expect(await ctx.service.likeLivestream('ls1', 'u1')).toEqual({ alreadyLiked: true });
    expect(ctx.prisma.livestreamLike.create).not.toHaveBeenCalled();

    ctx.prisma.livestreamLike.findUnique.mockResolvedValue(null);
    const err = Object.assign(new Error('unique'), { code: 'P2002' });
    ctx.prisma.livestreamLike.create.mockRejectedValue(err);
    expect(await ctx.service.likeLivestream('ls1', 'u2')).toEqual({ alreadyLiked: true });
  });

  it('like on missing stream throws NotFound', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(null);
    await expect(ctx.service.likeLivestream('nope', 'u1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('unlike is idempotent no-op when never liked', async () => {
    const err = Object.assign(new Error('missing'), { code: 'P2025' });
    ctx.prisma.livestreamLike.delete.mockRejectedValue(err);
    expect(await ctx.service.unlikeLivestream('ls1', 'u1')).toEqual({ wasLiked: false });
  });

  it('pinProduct: adds to the pinned set without clearing other pins; rejects cross-shop', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(LIVE);
    ctx.prisma.product.findUnique.mockResolvedValue({ id: 'p1', shopId: 'shop1' });
    ctx.prisma.livestreamProduct.findUnique.mockResolvedValue({ id: 'lp1' });
    ctx.prisma.livestreamProduct.findUniqueOrThrow.mockResolvedValue({
      id: 'lp1',
      isPinned: true,
      product: {
        id: 'p1',
        shopId: 'shop1',
        price: new Prisma.Decimal('100000'),
        discountPercent: 0,
        discountEndsAt: null,
      },
    });
    // Another product is already pinned — pinning p1 must keep it pinned.
    ctx.prisma.livestreamProduct.findMany.mockResolvedValue([
      { productId: 'p0' },
      { productId: 'p1' },
    ]);
    const row = await ctx.service.pinProduct('ls1', 'p1', 'seller1');
    expect(row.isPinned).toBe(true);
    // Only the targeted row is pinned (no room-wide clear updateMany).
    expect(ctx.prisma.livestreamProduct.updateMany).not.toHaveBeenCalled();
    expect(ctx.prisma.livestreamProduct.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'lp1' },
        data: expect.objectContaining({ isPinned: true }),
      }),
    );
    // Redis receives both the legacy singular field and the multi-pin array.
    expect(ctx.redis.setRoomState).toHaveBeenCalledWith('ls1', {
      pinnedProductId: 'p0',
      pinnedProductIds: ['p0', 'p1'],
    });

    ctx.prisma.product.findUnique.mockResolvedValue({ id: 'pX', shopId: 'other-shop' });
    await expect(ctx.service.pinProduct('ls1', 'pX', 'seller1')).rejects.toThrow(
      /does not belong to this shop/,
    );
  });

  it('unpinProduct: per-product unpin keeps other pins; no productId clears the room (legacy)', async () => {
    // Per-product unpin.
    ctx.prisma.livestreamProduct.findMany.mockResolvedValue([{ productId: 'p0' }]);
    const remaining = await ctx.service.unpinProduct('ls1', 'p1');
    expect(remaining).toEqual(['p0']);
    expect(ctx.prisma.livestreamProduct.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { livestreamId: 'ls1', productId: 'p1', isPinned: true } }),
    );

    // Legacy room-wide clear when no productId is supplied.
    ctx.prisma.livestreamProduct.findMany.mockResolvedValue([]);
    const cleared = await ctx.service.unpinProduct('ls1');
    expect(cleared).toEqual([]);
    expect(ctx.prisma.livestreamProduct.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { livestreamId: 'ls1', isPinned: true } }),
    );
  });

  it('pinProduct throws NotFound for missing livestream', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(null);
    await expect(ctx.service.pinProduct('nope', 'p1', 's1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
