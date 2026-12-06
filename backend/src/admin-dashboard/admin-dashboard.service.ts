import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { serializeDecimal } from '../common/serializers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DashboardOverviewPeriod } from './dto/dashboard-overview-query.dto.js';

function startOfDay(value: Date): Date {
  const result = new Date(value);
  result.setHours(0, 0, 0, 0);
  return result;
}

function addDays(value: Date, days: number): Date {
  const result = new Date(value);
  result.setDate(result.getDate() + days);
  return result;
}

function dateKey(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getBadges() {
    const [pendingWithdrawals, openReturns, pendingLivestreamReports] = await Promise.all([
      this.prisma.withdrawalRequest.count({ where: { status: 'PENDING' } }),
      this.prisma.return.count({
        where: {
          status: {
            in: ['REQUESTED', 'APPROVED', 'RETURNING', 'RETURNED', 'RECEIVED', 'REFUNDING'],
          },
        },
      }),
      this.prisma.livestreamReport.count({ where: { status: 'PENDING' } }),
    ]);
    return { pendingWithdrawals, openReturns, pendingLivestreamReports };
  }

  async getOverview(period: DashboardOverviewPeriod = '7d') {
    const now = new Date();
    const days = period === '30d' ? 30 : 7;
    const from = startOfDay(addDays(now, -(days - 1)));

    const [
      paymentTotal,
      platformRevenue,
      validOrders,
      activeShops,
      pendingWithdrawals,
      openReturns,
      payments,
      orders,
      pendingLivestreamReports,
    ] = await Promise.all([
      this.prisma.payment.aggregate({
        where: { status: 'SUCCESS' },
        _sum: { amount: true },
      }),
      this.prisma.sellerSettlement.aggregate({
        where: {
          order: { status: { not: 'CANCELLED' }, payment: { status: 'SUCCESS' } },
        },
        _sum: { platformFee: true },
      }),
      this.prisma.order.count({
        where: { status: { not: 'CANCELLED' }, payment: { status: 'SUCCESS' } },
      }),
      this.prisma.shop.count({ where: { status: 'ACTIVE' } }),
      this.prisma.withdrawalRequest.count({ where: { status: 'PENDING' } }),
      this.prisma.return.count({
        where: {
          status: {
            in: ['REQUESTED', 'APPROVED', 'RETURNING', 'RETURNED', 'RECEIVED', 'REFUNDING'],
          },
        },
      }),
      this.prisma.payment.findMany({
        where: { status: 'SUCCESS', createdAt: { gte: from, lte: now } },
        select: { amount: true, createdAt: true },
      }),
      this.prisma.order.findMany({
        where: {
          status: { not: 'CANCELLED' },
          payment: { status: 'SUCCESS' },
          createdAt: { gte: from, lte: now },
        },
        select: { createdAt: true },
      }),
      this.prisma.livestreamReport.count({ where: { status: 'PENDING' } }),
    ]);

    const trend = new Map<string, { gmv: Prisma.Decimal; orders: number }>();
    for (let index = 0; index < days; index += 1) {
      trend.set(dateKey(addDays(from, index)), { gmv: new Prisma.Decimal(0), orders: 0 });
    }
    for (const payment of payments) {
      const row = trend.get(dateKey(payment.createdAt));
      if (row != null) row.gmv = row.gmv.plus(payment.amount);
    }
    for (const order of orders) {
      const row = trend.get(dateKey(order.createdAt));
      if (row != null) row.orders += 1;
    }

    return {
      period: { preset: period, from: from.toISOString(), to: now.toISOString() },
      kpis: {
        gmv: serializeDecimal(paymentTotal._sum.amount ?? 0),
        platformRevenue: serializeDecimal(platformRevenue._sum.platformFee ?? 0),
        validOrders,
        activeShops,
      },
      triage: {
        pendingWithdrawals,
        openReturns,
        livestreamReports: pendingLivestreamReports,
      },
      trend: [...trend.entries()].map(([date, row]) => ({
        date,
        gmv: serializeDecimal(row.gmv),
        orders: row.orders,
      })),
    };
  }

  async getStats() {
    const [users, sellers, shops, products, inventorySum, orders, ordersByStatus, recentOrders] =
      await Promise.all([
        this.prisma.user.count(),
        this.prisma.user.count({ where: { role: 'SELLER' } }),
        this.prisma.shop.count(),
        this.prisma.product.count(),
        this.prisma.inventory.aggregate({ _sum: { quantity: true } }),
        this.prisma.order.count(),
        this.prisma.order.groupBy({ by: ['status'], _count: true }),
        this.prisma.order.findMany({
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: { shop: { select: { name: true } } },
        }),
      ]);

    const byStatus: Record<string, number> = {
      PREPARING: 0,
      PACKED: 0,
      SHIPPING: 0,
      ARRIVED: 0,
      DELIVERED: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    for (const group of ordersByStatus) byStatus[group.status] = group._count;

    return {
      counts: { users, sellers, shops, products, orders, totalInventory: inventorySum._sum.quantity ?? 0 },
      byStatus,
      recentOrders: recentOrders.map((order) => ({
        id: order.id,
        orderCode: order.orderCode,
        status: order.status,
        totalAmount: serializeDecimal(order.totalAmount),
        shopName: order.shop?.name ?? null,
        createdAt: order.createdAt,
      })),
    };
  }
}
