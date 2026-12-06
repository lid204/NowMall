import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SellerDashboardService } from './seller-dashboard.service.js';

function makePrisma() {
  return {
    order: {
      count: vi.fn(),
      groupBy: vi.fn(),
      findMany: vi.fn(),
    },
    inventory: { findMany: vi.fn() },
    return: { count: vi.fn() },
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

function seed(prisma: ReturnType<typeof makePrisma>) {
  prisma.order.count
    .mockResolvedValueOnce(3)
    .mockResolvedValueOnce(2)
    .mockResolvedValueOnce(9);
  prisma.order.groupBy.mockResolvedValue([
    { status: 'PREPARING', _count: 3 },
    { status: 'SHIPPING', _count: 2 },
  ]);
  prisma.order.findMany
    .mockResolvedValueOnce([
      {
        id: 'o1',
        orderCode: 'NM-001',
        createdAt: new Date('2026-11-18T03:00:00.000Z'),
        user: { fullName: 'Buyer A' },
        _count: { items: 2 },
      },
    ])
    .mockResolvedValueOnce([
      { createdAt: new Date() },
      { createdAt: new Date() },
    ]);
  prisma.inventory.findMany.mockResolvedValue([
    { productId: 'p1', quantity: 10, reservedQuantity: 5 },
    { productId: 'p2', quantity: 6, reservedQuantity: 0 },
    { productId: 'p3', quantity: 2, reservedQuantity: 10 },
  ]);
}

describe('SellerDashboardService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let shops: ReturnType<typeof makeShops>;
  let service: SellerDashboardService;

  beforeEach(() => {
    prisma = makePrisma();
    shops = makeShops();
    service = new SellerDashboardService(prisma as never, shops as never);
  });

  it('returns sidebar badges scoped to the authenticated seller shop', async () => {
    prisma.order.count.mockResolvedValueOnce(4);
    prisma.return.count.mockResolvedValueOnce(2);

    await expect(service.getBadges('seller-b')).resolves.toEqual({
      preparingOrders: 4,
      pendingReturns: 2,
    });
    expect(prisma.order.count).toHaveBeenCalledWith({
      where: { shopId: 'shop-b', status: 'PREPARING' },
    });
    expect(prisma.return.count).toHaveBeenCalledWith({
      where: {
        shopId: 'shop-b',
        status: {
          in: ['REQUESTED', 'APPROVED', 'RETURNING', 'RETURNED', 'RECEIVED', 'REFUNDING'],
        },
      },
    });
  });

  it('returns staff-safe operational KPIs, status defaults and quick actions', async () => {
    seed(prisma);

    const result = await service.get('seller-a');

    expect(result.kpis).toEqual({
      preparingOrders: 3,
      shippingOrders: 2,
      lowStockProducts: 2,
      monthlyOrders: 9,
    });
    expect(result.ordersByStatus.PREPARING).toBe(3);
    expect(result.ordersByStatus.SHIPPING).toBe(2);
    expect(result.ordersByStatus.COMPLETED).toBe(0);
    expect(result.ordersByStatus.CANCELLED).toBe(0);
    expect(result.preparingOrders[0]).toMatchObject({
      id: 'o1',
      orderCode: 'NM-001',
      customerName: 'Buyer A',
      itemCount: 2,
    });
    expect(JSON.stringify(result)).not.toMatch(/revenue|profit|wallet|balance|amount|fee/i);
  });

  it('zero-fills exactly seven calendar days', async () => {
    seed(prisma);

    const result = await service.get('seller-a');

    expect(result.dailyOrders).toHaveLength(7);
    expect(result.dailyOrders.reduce((sum, row) => sum + row.orders, 0)).toBe(2);
    expect(result.dailyOrders.some((row) => row.orders === 0)).toBe(true);
    expect(result.dailyOrders.map((row) => row.date)).toEqual(
      result.dailyOrders.map((row) => row.date).sort(),
    );
  });

  it('counts low stock from available quantity including reserved stock', async () => {
    seed(prisma);

    await service.get('seller-a');

    expect(prisma.inventory.findMany).toHaveBeenCalledWith({
      where: { product: { shopId: 'shop-a' } },
      select: { productId: true, quantity: true, reservedQuantity: true },
    });
  });

  it('scopes every database query to the current seller shop', async () => {
    seed(prisma);

    await service.get('seller-b');

    for (const call of prisma.order.count.mock.calls) {
      expect(call[0].where.shopId).toBe('shop-b');
    }
    expect(prisma.order.groupBy.mock.calls[0][0].where.shopId).toBe('shop-b');
    expect(prisma.order.findMany.mock.calls[0][0].where.shopId).toBe('shop-b');
    expect(prisma.order.findMany.mock.calls[1][0].where.shopId).toBe('shop-b');
    expect(prisma.inventory.findMany.mock.calls[0][0].where.product.shopId).toBe('shop-b');
  });

  it('rejects a seller without a shop before querying operational data', async () => {
    await expect(service.get('missing')).rejects.toThrow(NotFoundException);
    expect(prisma.order.count).not.toHaveBeenCalled();
  });
});
