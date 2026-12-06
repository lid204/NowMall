import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminDashboardService } from './admin-dashboard.service.js';

function makePrisma() {
  return {
    payment: { aggregate: vi.fn(), findMany: vi.fn() },
    sellerSettlement: { aggregate: vi.fn() },
    order: { count: vi.fn(), findMany: vi.fn(), groupBy: vi.fn() },
    shop: { count: vi.fn() },
    withdrawalRequest: { count: vi.fn() },
    return: { count: vi.fn() },
    livestreamReport: { count: vi.fn() },
    user: { count: vi.fn() },
    product: { count: vi.fn() },
    inventory: { aggregate: vi.fn() },
  };
}

describe('AdminDashboardService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: AdminDashboardService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new AdminDashboardService(prisma as never);
    prisma.payment.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal('1000') } });
    prisma.sellerSettlement.aggregate.mockResolvedValue({
      _sum: { platformFee: new Prisma.Decimal('75.5') },
    });
    prisma.order.count.mockResolvedValue(4);
    prisma.shop.count.mockResolvedValue(2);
    prisma.withdrawalRequest.count.mockResolvedValue(3);
    prisma.return.count.mockResolvedValue(5);
    prisma.livestreamReport.count.mockResolvedValue(6);
    prisma.payment.findMany.mockResolvedValue([]);
    prisma.order.findMany.mockResolvedValue([]);
  });

  it('returns pending operational badge counts', async () => {
    await expect(service.getBadges()).resolves.toEqual({
      pendingWithdrawals: 3,
      openReturns: 5,
      pendingLivestreamReports: 6,
    });
    expect(prisma.withdrawalRequest.count).toHaveBeenCalledWith({ where: { status: 'PENDING' } });
    expect(prisma.livestreamReport.count).toHaveBeenCalledWith({ where: { status: 'PENDING' } });
  });

  it('returns executive KPIs, actionable triage and a zero-filled seven-day trend', async () => {
    const result = await service.getOverview('7d');

    expect(result.kpis).toEqual({
      gmv: '1000.00',
      platformRevenue: '75.50',
      validOrders: 4,
      activeShops: 2,
    });
    expect(result.triage).toEqual({
      pendingWithdrawals: 3,
      openReturns: 5,
      livestreamReports: 6,
    });
    expect(result.trend).toHaveLength(7);
    expect(result.trend.every((row) => row.gmv === '0.00' && row.orders === 0)).toBe(true);
    expect(prisma.return.count).toHaveBeenCalledWith({
      where: {
        status: {
          in: ['REQUESTED', 'APPROVED', 'RETURNING', 'RETURNED', 'RECEIVED', 'REFUNDING'],
        },
      },
    });
  });

  it('uses successful-payment truth and excludes cancelled orders', async () => {
    await service.getOverview('30d');

    expect(prisma.payment.aggregate).toHaveBeenCalledWith({
      where: { status: 'SUCCESS' },
      _sum: { amount: true },
    });
    expect(prisma.sellerSettlement.aggregate).toHaveBeenCalledWith({
      where: {
        order: { status: { not: 'CANCELLED' }, payment: { status: 'SUCCESS' } },
      },
      _sum: { platformFee: true },
    });
    expect(prisma.order.count).toHaveBeenCalledWith({
      where: { status: { not: 'CANCELLED' }, payment: { status: 'SUCCESS' } },
    });
  });

  it('groups GMV and valid order volume into matching calendar days', async () => {
    const today = new Date();
    prisma.payment.findMany.mockResolvedValue([
      { amount: new Prisma.Decimal('250.25'), createdAt: today },
    ]);
    prisma.order.findMany.mockResolvedValue([{ createdAt: today }, { createdAt: today }]);

    const result = await service.getOverview('7d');
    const latest = result.trend.at(-1);

    expect(latest).toMatchObject({ gmv: '250.25', orders: 2 });
  });
});
