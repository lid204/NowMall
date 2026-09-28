import { NotFoundException } from '@nestjs/common';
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

type Ctx = {
  prisma: ReturnType<typeof makePrisma>;
  service: LivestreamsService;
};

function setup(): Ctx {
  const prisma = makePrisma();
  const service = new LivestreamsService(prisma as never, makeRedis() as never);
  return { prisma, service };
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
    ctx.prisma.livestream.findUnique.mockResolvedValue({ ...LIVE, status: 'SCHEDULED' });
    ctx.prisma.livestream.update.mockResolvedValue({ ...LIVE, status: 'LIVE' });
    const out = await ctx.service.startLivestream('ls1', 'u1');
    expect(out.status).toBe('LIVE');
    expect(ctx.prisma.livestream.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'LIVE' }) }),
    );
  });

  it('start twice rejected (LIVE → LIVE invalid)', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(LIVE);
    await expect(ctx.service.startLivestream('ls1', 'u1')).rejects.toThrow(/Cannot start/);
    expect(ctx.prisma.livestream.update).not.toHaveBeenCalled();
  });

  it('end: LIVE → ENDED OK and invalid jump rejected (SCHEDULED → ENDED)', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(LIVE);
    ctx.prisma.livestream.update.mockResolvedValue({ ...LIVE, status: 'ENDED' });
    const out = await ctx.service.endLivestream('ls1', 'u1');
    expect(out.status).toBe('ENDED');

    ctx.prisma.livestream.findUnique.mockResolvedValue({ ...LIVE, status: 'SCHEDULED' });
    await expect(ctx.service.endLivestream('ls1', 'u1')).rejects.toThrow(/Cannot end/);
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

  it('pinProduct: unpins current then pins new atomically; rejects cross-shop', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(LIVE);
    ctx.prisma.product.findUnique.mockResolvedValue({ id: 'p1', shopId: 'shop1' });
    ctx.prisma.livestreamProduct.findUnique.mockResolvedValue({ id: 'lp1' });
    ctx.prisma.livestreamProduct.findUniqueOrThrow.mockResolvedValue({ id: 'lp1', isPinned: true });
    const row = await ctx.service.pinProduct('ls1', 'p1', 'seller1');
    expect(row.isPinned).toBe(true);
    expect(ctx.prisma.$transaction).toHaveBeenCalledTimes(1);

    ctx.prisma.product.findUnique.mockResolvedValue({ id: 'pX', shopId: 'other-shop' });
    await expect(ctx.service.pinProduct('ls1', 'pX', 'seller1')).rejects.toThrow(
      /does not belong to this shop/,
    );
  });

  it('pinProduct throws NotFound for missing livestream', async () => {
    ctx.prisma.livestream.findUnique.mockResolvedValue(null);
    await expect(ctx.service.pinProduct('nope', 'p1', 's1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
