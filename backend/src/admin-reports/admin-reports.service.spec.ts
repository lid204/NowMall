import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminReportsService } from './admin-reports.service.js';

function makePrisma() {
  return {
    payment: { findMany: vi.fn() },
    sellerSettlement: { findMany: vi.fn() },
    wallet: { findMany: vi.fn() },
    withdrawalRequest: { findMany: vi.fn() },
    orderItem: { findMany: vi.fn() },
    inventory: { findMany: vi.fn() },
  };
}

const SHOP = { id: 'shop-1', name: 'Shop A' };

describe('AdminReportsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: AdminReportsService;
  let today: Date;

  beforeEach(() => {
    prisma = makePrisma();
    service = new AdminReportsService(prisma as never);
    today = new Date();
    prisma.payment.findMany.mockResolvedValue([]);
    prisma.sellerSettlement.findMany.mockResolvedValue([]);
    prisma.wallet.findMany.mockResolvedValue([]);
    prisma.withdrawalRequest.findMany.mockResolvedValue([]);
    prisma.orderItem.findMany.mockResolvedValue([]);
    prisma.inventory.findMany.mockResolvedValue([]);
  });

  it('returns zeroed cashflow and a zero-filled 7-day trend for empty data', async () => {
    const result = await service.get('7d');

    expect(result.cashflow).toEqual({
      gmv: '0.00',
      escrowBalance: '0.00',
      availableSellerBalance: '0.00',
      completedWithdrawals: '0.00',
      platformFee: '0.00',
    });
    expect(result.dailyCashflow).toHaveLength(7);
    expect(result.topProducts).toEqual([]);
    expect(result.slowMovingProducts).toEqual([]);
  });

  it('uses successful-payment order truth and Decimal aggregation', async () => {
    prisma.payment.findMany.mockResolvedValue([
      { amount: new Prisma.Decimal('100.10'), createdAt: today },
      { amount: new Prisma.Decimal('200.20'), createdAt: today },
    ]);
    prisma.sellerSettlement.findMany.mockResolvedValue([
      { platformFee: new Prisma.Decimal('5.05'), order: { createdAt: today } },
      { platformFee: new Prisma.Decimal('6.06'), order: { createdAt: today } },
    ]);
    prisma.wallet.findMany.mockResolvedValue([
      { holdBalance: new Prisma.Decimal('40'), balance: new Prisma.Decimal('50') },
      { holdBalance: new Prisma.Decimal('10'), balance: new Prisma.Decimal('20') },
    ]);
    prisma.withdrawalRequest.findMany.mockResolvedValue([
      { amount: new Prisma.Decimal('15.15'), updatedAt: today },
    ]);

    const result = await service.get('30d');

    expect(result.cashflow).toEqual({
      gmv: '300.30',
      escrowBalance: '50.00',
      availableSellerBalance: '70.00',
      completedWithdrawals: '15.15',
      platformFee: '11.11',
    });
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'SUCCESS', createdAt: expect.any(Object) } }),
    );
    expect(prisma.sellerSettlement.findMany).toHaveBeenCalledWith({
      where: {
        order: {
          status: { not: 'CANCELLED' },
          payment: { status: 'SUCCESS' },
          createdAt: expect.any(Object),
        },
      },
      select: { platformFee: true, order: { select: { createdAt: true } } },
    });
    expect(prisma.withdrawalRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'COMPLETED', updatedAt: expect.any(Object) },
      }),
    );
  });

  it('handles null nested relations without throwing in product aggregations', async () => {
    prisma.sellerSettlement.findMany.mockResolvedValue([
      { platformFee: new Prisma.Decimal('5'), order: null },
      { platformFee: new Prisma.Decimal('7'), order: { createdAt: today } },
    ]);
    prisma.orderItem.findMany.mockResolvedValue([
      {
        productId: 'p-valid',
        productName: 'Valid',
        quantity: 1,
        subtotal: new Prisma.Decimal('10'),
        order: { shop: null },
      },
      {
        productId: 'p-orphan',
        productName: 'Orphan',
        quantity: 2,
        subtotal: new Prisma.Decimal('20'),
        order: null,
      },
    ]);
    prisma.inventory.findMany.mockResolvedValue([
      { quantity: 10, reservedQuantity: 0, product: null },
      { quantity: 8, reservedQuantity: 0, product: { id: 'p-orphan', name: 'Orphan', shop: null } },
      { quantity: 6, reservedQuantity: 0, product: { id: 'p-3', name: 'Product 3', shop: SHOP } },
    ]);

    await expect(service.get('7d')).resolves.toMatchObject({
      cashflow: expect.objectContaining({ platformFee: '12.00' }),
      topProducts: [],
      slowMovingProducts: [
        expect.objectContaining({ productId: 'p-3', availableQuantity: 6 }),
      ],
    });
  });

  it('merges top products and excludes sold or unavailable stock from slow-moving inventory', async () => {
    prisma.orderItem.findMany.mockResolvedValue([
      {
        productId: 'p1',
        productName: 'Product 1',
        quantity: 2,
        subtotal: new Prisma.Decimal('20'),
        order: { shop: SHOP },
      },
      {
        productId: 'p1',
        productName: 'Product 1',
        quantity: 3,
        subtotal: new Prisma.Decimal('30'),
        order: { shop: SHOP },
      },
    ]);
    prisma.inventory.findMany.mockResolvedValue([
      {
        quantity: 100,
        reservedQuantity: 0,
        product: { id: 'p1', name: 'Product 1', shop: SHOP },
      },
      {
        quantity: 80,
        reservedQuantity: 70,
        product: { id: 'p2', name: 'Product 2', shop: SHOP },
      },
      {
        quantity: 50,
        reservedQuantity: 50,
        product: { id: 'p3', name: 'Product 3', shop: SHOP },
      },
      {
        quantity: 20,
        reservedQuantity: 0,
        product: { id: 'p4', name: 'Product 4', shop: SHOP },
      },
    ]);

    const result = await service.get('all');

    expect(result.period.from).toBeNull();
    expect(result.topProducts).toEqual([
      {
        productId: 'p1',
        productName: 'Product 1',
        shop: SHOP,
        quantitySold: 5,
        revenue: '50.00',
      },
    ]);
    expect(result.slowMovingProducts).toEqual([
      expect.objectContaining({ productId: 'p4', availableQuantity: 20 }),
      expect.objectContaining({ productId: 'p2', availableQuantity: 10 }),
    ]);
  });
});
