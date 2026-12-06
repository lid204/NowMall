import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EFFECTIVE_RETURN_STATUSES } from '../returns/return-policy.js';
import { OrdersCompletionScheduler } from './orders-completion.scheduler.js';

function makeDeps() {
  const prisma = {
    order: { findMany: vi.fn() },
  };
  const orders = {
    completeOrder: vi.fn(),
  };
  const scheduler = new OrdersCompletionScheduler(prisma as never, orders as never);
  return { prisma, orders, scheduler };
}

describe('OrdersCompletionScheduler', () => {
  let ctx: ReturnType<typeof makeDeps>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-11T12:00:00.000Z'));
    ctx = makeDeps();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('scans delivered orders at the three-day cutoff with legacy updatedAt fallback', async () => {
    ctx.prisma.order.findMany.mockResolvedValue([]);

    await ctx.scheduler.completeExpiredDeliveries();

    const deadline = new Date('2026-11-08T12:00:00.000Z');
    expect(ctx.prisma.order.findMany).toHaveBeenCalledWith({
      where: {
        status: 'DELIVERED',
        OR: [
          { deliveredAt: { lte: deadline } },
          { deliveredAt: null, updatedAt: { lte: deadline } },
        ],
        returns: {
          none: { status: { in: [...EFFECTIVE_RETURN_STATUSES] } },
        },
      },
      select: { id: true },
      take: 500,
      orderBy: { updatedAt: 'asc' },
    });
  });

  it('continues completing later orders when one order fails', async () => {
    ctx.prisma.order.findMany.mockResolvedValue([{ id: 'o1' }, { id: 'o2' }, { id: 'o3' }]);
    ctx.orders.completeOrder
      .mockResolvedValueOnce({ id: 'o1' })
      .mockRejectedValueOnce(new Error('escrow failure'))
      .mockResolvedValueOnce({ id: 'o3' });

    await ctx.scheduler.completeExpiredDeliveries();

    expect(ctx.orders.completeOrder.mock.calls).toEqual([
      ['o1', 'SYSTEM_AUTO_COMPLETE'],
      ['o2', 'SYSTEM_AUTO_COMPLETE'],
      ['o3', 'SYSTEM_AUTO_COMPLETE'],
    ]);
  });

  it('skips an overlapping run', async () => {
    (ctx.scheduler as unknown as { running: boolean }).running = true;

    await ctx.scheduler.completeExpiredDeliveries();

    expect(ctx.prisma.order.findMany).not.toHaveBeenCalled();
    expect(ctx.orders.completeOrder).not.toHaveBeenCalled();
  });

  it('releases the overlap guard after a scan failure', async () => {
    ctx.prisma.order.findMany.mockRejectedValueOnce(new Error('database unavailable'));

    await ctx.scheduler.completeExpiredDeliveries();
    ctx.prisma.order.findMany.mockResolvedValueOnce([]);
    await ctx.scheduler.completeExpiredDeliveries();

    expect(ctx.prisma.order.findMany).toHaveBeenCalledTimes(2);
  });
});
