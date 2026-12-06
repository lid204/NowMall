import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SellerAnalyticsService, resolveAnalyticsPeriod } from './seller-analytics.service.js';

function makePrisma() {
  return {
    sellerSettlement: { findMany: vi.fn() },
  };
}

function makeShops() {
  return {
    requireShopByOwnerId: vi.fn(async (userId: string) => {
      if (userId === 'missing') throw new NotFoundException('Shop not found for seller');
      return {
        id: userId === 'seller-b' ? 'shop-b' : 'shop-a',
        ownerId: userId,
        name: 'Shop A',
        slug: 'shop-a',
      };
    }),
  };
}

function settlement(
  overrides: Partial<{
    grossAmount: Prisma.Decimal;
    platformFee: Prisma.Decimal;
    sellerAmount: Prisma.Decimal;
    createdAt: Date;
    items: { productId: string; productName: string; quantity: number; subtotal: Prisma.Decimal }[];
  }> = {},
) {
  return {
    grossAmount: overrides.grossAmount ?? new Prisma.Decimal('100000.00'),
    platformFee: overrides.platformFee ?? new Prisma.Decimal('5000.00'),
    sellerAmount: overrides.sellerAmount ?? new Prisma.Decimal('95000.00'),
    order: {
      createdAt: overrides.createdAt ?? new Date(),
      items: overrides.items ?? [
        {
          productId: 'p1',
          productName: 'Product 1',
          quantity: 1,
          subtotal: new Prisma.Decimal('100000.00'),
        },
      ],
    },
  };
}

describe('SellerAnalyticsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let shops: ReturnType<typeof makeShops>;
  let service: SellerAnalyticsService;

  beforeEach(() => {
    prisma = makePrisma();
    shops = makeShops();
    service = new SellerAnalyticsService(prisma as never, shops as never);
  });

  it('uses paid settlement snapshots as the finance source of truth', async () => {
    prisma.sellerSettlement.findMany.mockResolvedValue([
      settlement(),
      settlement({
        grossAmount: new Prisma.Decimal('250000.00'),
        platformFee: new Prisma.Decimal('12500.00'),
        sellerAmount: new Prisma.Decimal('237500.00'),
        items: [
          {
            productId: 'p2',
            productName: 'Product 2',
            quantity: 2,
            subtotal: new Prisma.Decimal('250000.00'),
          },
        ],
      }),
    ]);

    const result = await service.get('seller-a', { period: '30d' });

    expect(result.totals).toEqual({
      gmv: '350000.00',
      platformFee: '17500.00',
      netRevenue: '332500.00',
    });
    expect(prisma.sellerSettlement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          shopId: 'shop-a',
          status: { in: ['PENDING', 'READY', 'SETTLED'] },
          order: expect.objectContaining({
            status: { not: 'CANCELLED' },
            payment: { status: 'SUCCESS' },
            createdAt: expect.objectContaining({ gte: expect.any(Date), lte: expect.any(Date) }),
          }),
        }),
      }),
    );
  });

  it('zero-fills the selected 7-day range and aggregates net revenue by day', async () => {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    prisma.sellerSettlement.findMany.mockResolvedValue([
      settlement({ sellerAmount: new Prisma.Decimal('100.00'), createdAt: yesterday }),
      settlement({ sellerAmount: new Prisma.Decimal('50.00'), createdAt: yesterday }),
    ]);

    const result = await service.get('seller-a', { period: '7d' });

    expect(result.dailyNetRevenue).toHaveLength(7);
    expect(result.dailyNetRevenue.filter((row) => row.netRevenue !== '0.00')).toHaveLength(1);
    expect(result.dailyNetRevenue.find((row) => row.netRevenue === '150.00')).toBeDefined();
  });

  it('ranks the top five products by revenue and aggregates quantity', async () => {
    prisma.sellerSettlement.findMany.mockResolvedValue([
      settlement({
        items: [
          { productId: 'p1', productName: 'A', quantity: 1, subtotal: new Prisma.Decimal('20.00') },
          { productId: 'p2', productName: 'B', quantity: 2, subtotal: new Prisma.Decimal('80.00') },
          { productId: 'p1', productName: 'A', quantity: 3, subtotal: new Prisma.Decimal('60.00') },
          { productId: 'p3', productName: 'C', quantity: 1, subtotal: new Prisma.Decimal('50.00') },
          { productId: 'p4', productName: 'D', quantity: 1, subtotal: new Prisma.Decimal('40.00') },
          { productId: 'p5', productName: 'E', quantity: 1, subtotal: new Prisma.Decimal('30.00') },
          { productId: 'p6', productName: 'F', quantity: 1, subtotal: new Prisma.Decimal('10.00') },
        ],
      }),
    ]);

    const result = await service.get('seller-a', { period: '30d' });

    expect(result.topProducts).toHaveLength(5);
    expect(result.topProducts[0]).toEqual({
      productId: 'p1',
      productName: 'A',
      quantitySold: 4,
      revenue: '80.00',
    });
    expect(result.topProducts[1].productId).toBe('p2');
    expect(result.topProducts.map((row) => row.productId)).not.toContain('p6');
  });

  it('supports all-time reporting without a createdAt filter', async () => {
    prisma.sellerSettlement.findMany.mockResolvedValue([
      settlement({ createdAt: new Date('2020-01-02T00:00:00.000Z') }),
      settlement({ createdAt: new Date('2026-11-01T00:00:00.000Z') }),
    ]);

    const result = await service.get('seller-a', { period: 'all' });
    const args = prisma.sellerSettlement.findMany.mock.calls[0][0];

    expect(args.where.order).not.toHaveProperty('createdAt');
    expect(result.period.preset).toBe('all');
    expect(result.period.from).toBe('2020-01-02T00:00:00.000Z');
    expect(result.dailyNetRevenue).toHaveLength(2);
  });

  it('returns zero totals and an appropriate empty series', async () => {
    prisma.sellerSettlement.findMany.mockResolvedValue([]);

    const ranged = await service.get('seller-a', { period: '7d' });
    const allTime = await service.get('seller-a', { period: 'all' });

    expect(ranged.totals).toEqual({ gmv: '0.00', platformFee: '0.00', netRevenue: '0.00' });
    expect(ranged.dailyNetRevenue).toHaveLength(7);
    expect(allTime.dailyNetRevenue).toEqual([]);
    expect(allTime.period.from).toBeNull();
    expect(allTime.topProducts).toEqual([]);
  });

  it('isolates seller shops and rejects a seller without a shop', async () => {
    prisma.sellerSettlement.findMany.mockResolvedValue([]);

    await service.get('seller-b', { period: '30d' });
    expect(prisma.sellerSettlement.findMany.mock.calls[0][0].where.shopId).toBe('shop-b');

    await expect(service.get('missing', {})).rejects.toThrow(NotFoundException);
  });
});

describe('resolveAnalyticsPeriod', () => {
  const now = new Date('2026-11-19T12:00:00.000Z');

  it('defaults to 30 days inclusive', () => {
    const result = resolveAnalyticsPeriod(undefined, now);
    expect(result.preset).toBe('30d');
    expect(result.from).not.toBeNull();
    expect(result.to).toBe(now);
  });

  it('accepts 7d and all', () => {
    expect(resolveAnalyticsPeriod('7d', now).preset).toBe('7d');
    expect(resolveAnalyticsPeriod('all', now).from).toBeNull();
  });

  it('rejects unsupported periods', () => {
    expect(() => resolveAnalyticsPeriod('90d', now)).toThrow(BadRequestException);
  });
});
