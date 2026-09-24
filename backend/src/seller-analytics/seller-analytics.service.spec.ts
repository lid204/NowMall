import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SellerAnalyticsService, resolveDateRange } from './seller-analytics.service.js';

function makeShop(overrides: Record<string, unknown> = {}) {
  return {
    id: 'shop1',
    ownerId: 's1',
    name: 'Shop 1',
    slug: 'shop-1',
    description: null,
    logo: null,
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeShopsService(shopBySeller: Record<string, Record<string, unknown> | null>) {
  return {
    requireShopByOwnerId: vi.fn(async (sellerId: string) => {
      const shop = shopBySeller[sellerId];
      if (shop == null) throw new NotFoundException('Shop not found for seller');
      return shop;
    }),
  };
}

function makePrisma() {
  return {
    order: {
      aggregate: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
      findMany: vi.fn(),
    },
    product: { count: vi.fn() },
    inventory: {
      aggregate: vi.fn(),
      findMany: vi.fn(),
    },
    // orderItem groupBy used via fetchTopProducts; provide orderItem only if needed
    orderItem: {
      groupBy: vi.fn(),
      findMany: vi.fn(),
    },
  };
}

function seedSuccessMocks(prisma: ReturnType<typeof makePrisma>) {
  prisma.order.aggregate.mockResolvedValue({ _sum: { totalAmount: new Prisma.Decimal('1250000.00') } });
  prisma.order.count.mockResolvedValue(7);
  prisma.order.groupBy.mockResolvedValue([
    { status: 'PREPARING', _count: 2 },
    { status: 'DELIVERED', _count: 5 },
  ]);
  prisma.product.count.mockResolvedValue(10);
  prisma.inventory.aggregate.mockResolvedValue({ _sum: { quantity: 320 } });
  prisma.inventory.findMany.mockResolvedValue([
    { productId: 'p1', quantity: 3, product: { name: 'Low A' } },
    { productId: 'p2', quantity: 5, product: { name: 'Low B' } },
  ]);
  (prisma.orderItem.groupBy as ReturnType<typeof vi.fn>).mockResolvedValue([
    {
      productId: 'p1',
      productName: 'Top A',
      _sum: { quantity: 12, subtotal: new Prisma.Decimal('1200000.00') },
    },
    {
      productId: 'p2',
      productName: 'Top B',
      _sum: { quantity: 4, subtotal: new Prisma.Decimal('200000.00') },
    },
  ]);
  prisma.order.findMany.mockResolvedValue([
    { totalAmount: new Prisma.Decimal('1000000.00'), createdAt: new Date('2026-09-20T10:00:00Z') },
    { totalAmount: new Prisma.Decimal('250000.00'), createdAt: new Date('2026-09-21T10:00:00Z') },
  ]);
}

describe('SellerAnalyticsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let shops: ReturnType<typeof makeShopsService>;
  let service: SellerAnalyticsService;

  beforeEach(() => {
    prisma = makePrisma();
    shops = makeShopsService({ s1: makeShop(), s2: makeShop({ id: 'shop2', ownerId: 's2' }) });
    service = new SellerAnalyticsService(prisma as never, shops as never);
    vi.clearAllMocks();
  });

  it('returns full analytics for own shop', async () => {
    seedSuccessMocks(prisma);
    const r = await service.get('s1', { period: '30d' });
    expect(r.shop.id).toBe('shop1');
    expect(r.revenue.total).toBe('1250000.00');
    expect(r.orders.total).toBe(7);
    expect(r.orders.byStatus.PREPARING).toBe(2);
    expect(r.orders.byStatus.DELIVERED).toBe(5);
    expect(r.orders.byStatus.PACKED).toBe(0); // missing status defaults to 0
    expect(r.products.total).toBe(10);
    expect(r.products.inventory.totalQuantity).toBe(320);
    expect(r.products.inventory.lowStock).toBe(2);
    expect(r.topProducts).toHaveLength(2);
    expect(r.topProducts[0].productId).toBe('p1');
    expect(r.revenue.series).toHaveLength(2);
  });

  it('throws 404 for seller without shop', async () => {
    shops = makeShopsService({});
    service = new SellerAnalyticsService(prisma as never, shops as never);
    await expect(service.get('unknown', {})).rejects.toThrow(NotFoundException);
  });

  it('restricts every query to own shopId (A/B isolation)', async () => {
    seedSuccessMocks(prisma);
    await service.get('s1', { period: '7d' });
    // order revenue aggregate must be filtered by own shopId and exclude CANCELLED
    expect(prisma.order.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          shopId: 'shop1',
          status: { not: 'CANCELLED' },
        }),
      }),
    );
    expect(prisma.product.count).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ shopId: 'shop1' }) }),
    );

    // Seller B → different shopId
    prisma.order.aggregate.mockClear();
    prisma.product.count.mockClear();
    await service.get('s2', { period: '7d' });
    expect(prisma.order.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ shopId: 'shop2' }) }),
    );
    expect(prisma.product.count).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ shopId: 'shop2' }) }),
    );
  });

  it('revenue excludes CANCELLED and uses Order.totalAmount', async () => {
    seedSuccessMocks(prisma);
    await service.get('s1', {});
    const revenueCall = (prisma.order.aggregate as ReturnType<typeof vi.fn>).mock.calls[0][0] as {
      where: Record<string, unknown>;
      _sum: Record<string, boolean>;
    };
    expect(revenueCall.where.status).toEqual({ not: 'CANCELLED' });
    expect(revenueCall._sum.totalAmount).toBe(true);
    // revenue series also excludes CANCELLED
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: { not: 'CANCELLED' } }),
      }),
    );
  });

  it('top products query is scoped to shopId via order relation', async () => {
    seedSuccessMocks(prisma);
    await service.get('s1', { period: '7d' });
    expect(prisma.orderItem.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          order: expect.objectContaining({ shopId: 'shop1' }),
        }),
      }),
    );
  });

  it('falls back to findMany aggregation when groupBy relation filter unsupported', async () => {
    seedSuccessMocks(prisma);
    (prisma.orderItem.groupBy as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('relation filter not supported'),
    );
    prisma.orderItem.findMany.mockResolvedValue([
      { productId: 'p1', productName: 'Top A', quantity: 2, subtotal: new Prisma.Decimal('200000.00') },
      { productId: 'p1', productName: 'Top A', quantity: 3, subtotal: new Prisma.Decimal('300000.00') },
    ]);
    const r = await service.get('s1', {});
    expect(prisma.orderItem.findMany).toHaveBeenCalled();
    expect(r.topProducts).toHaveLength(1);
    expect(r.topProducts[0].quantitySold).toBe(5);
    expect(r.topProducts[0].revenue).toBe('500000.00');
  });

  it('returns empty analytics when no data', async () => {
    prisma.order.aggregate.mockResolvedValue({ _sum: { totalAmount: null } });
    prisma.order.count.mockResolvedValue(0);
    prisma.order.groupBy.mockResolvedValue([]);
    prisma.product.count.mockResolvedValue(0);
    prisma.inventory.aggregate.mockResolvedValue({ _sum: { quantity: null } });
    prisma.inventory.findMany.mockResolvedValue([]);
    (prisma.orderItem.groupBy as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    prisma.order.findMany.mockResolvedValue([]);

    const r = await service.get('s1', {});
    expect(r.revenue.total).toBe('0.00');
    expect(r.orders.total).toBe(0);
    expect(r.products.total).toBe(0);
    expect(r.topProducts).toEqual([]);
    expect(r.revenue.series).toEqual([]);
  });

  it('low stock uses threshold <= 5', async () => {
    seedSuccessMocks(prisma);
    await service.get('s1', {});
    expect(prisma.inventory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ quantity: { lte: 5 } }),
      }),
    );
  });

  it('resolveDateRange: custom missing from/to → 400', () => {
    expect(() => resolveDateRange('custom', undefined, '2026-09-24')).toThrow(BadRequestException);
  });

  it('resolveDateRange: from > to → 400', () => {
    expect(() => resolveDateRange('custom', '2026-09-25', '2026-09-24')).toThrow(BadRequestException);
  });

  it('resolveDateRange: today gives start/end of day', () => {
    const { gte, lte, preset } = resolveDateRange('today', undefined, undefined);
    expect(preset).toBe('today');
    expect(gte.getHours()).toBe(0);
    expect(lte.getHours()).toBe(23);
    expect(gte <= lte).toBe(true);
  });

  it('resolveDateRange: invalid period → 400', () => {
    expect(() => resolveDateRange('year', undefined, undefined)).toThrow(BadRequestException);
  });
});
