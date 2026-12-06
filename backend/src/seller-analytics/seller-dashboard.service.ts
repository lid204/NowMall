import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ShopsService } from '../shops/shops.service.js';

const LOW_STOCK_THRESHOLD = 5;
const DASHBOARD_DAYS = 7;
const PREPARING_PREVIEW_LIMIT = 5;

const ORDER_STATUSES = [
  'PREPARING',
  'PACKED',
  'SHIPPING',
  'ARRIVED',
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
] as const;

type OrderStatusKey = (typeof ORDER_STATUSES)[number];

export type SellerDashboardBadges = {
  preparingOrders: number;
  pendingReturns: number;
};

export type SellerDashboardResponse = {
  shop: { id: string; name: string; slug: string };
  kpis: {
    preparingOrders: number;
    shippingOrders: number;
    lowStockProducts: number;
    monthlyOrders: number;
  };
  dailyOrders: { date: string; orders: number }[];
  ordersByStatus: Record<OrderStatusKey, number>;
  preparingOrders: {
    id: string;
    orderCode: string;
    createdAt: string;
    customerName: string;
    itemCount: number;
  }[];
};

function startOfDay(value: Date): Date {
  const result = new Date(value);
  result.setHours(0, 0, 0, 0);
  return result;
}

function startOfMonth(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), 1, 0, 0, 0, 0);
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

function emptyStatusCounts(): Record<OrderStatusKey, number> {
  const result = {} as Record<OrderStatusKey, number>;
  for (const status of ORDER_STATUSES) result[status] = 0;
  return result;
}

/**
 * Operational seller overview. The response deliberately contains only
 * fulfillment and inventory counts — no amounts, fees, wallet or settlement
 * fields — so staff can use the dashboard without seeing financial data.
 */
@Injectable()
export class SellerDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shops: ShopsService,
  ) {}

  async getBadges(userId: string): Promise<SellerDashboardBadges> {
    const shop = await this.shops.requireShopByOwnerId(userId);
    const [preparingOrders, pendingReturns] = await Promise.all([
      this.prisma.order.count({ where: { shopId: shop.id, status: 'PREPARING' } }),
      this.prisma.return.count({
        where: {
          shopId: shop.id,
          status: {
            in: ['REQUESTED', 'APPROVED', 'RETURNING', 'RETURNED', 'RECEIVED', 'REFUNDING'],
          },
        },
      }),
    ]);
    return { preparingOrders, pendingReturns };
  }

  async get(userId: string): Promise<SellerDashboardResponse> {
    const shop = await this.shops.requireShopByOwnerId(userId);
    const shopId = shop.id;
    const now = new Date();
    const sevenDaysAgo = startOfDay(addDays(now, -(DASHBOARD_DAYS - 1)));
    const monthStart = startOfMonth(now);

    const [preparingCount, shippingCount, monthlyCount, statusRows, recentOrders, dailyRows, inventoryRows] =
      await Promise.all([
        this.prisma.order.count({ where: { shopId, status: 'PREPARING' } }),
        this.prisma.order.count({ where: { shopId, status: 'SHIPPING' } }),
        this.prisma.order.count({
          where: { shopId, createdAt: { gte: monthStart, lte: now } },
        }),
        this.prisma.order.groupBy({
          by: ['status'],
          where: { shopId },
          _count: true,
        }),
        this.prisma.order.findMany({
          where: { shopId, status: 'PREPARING' },
          select: {
            id: true,
            orderCode: true,
            createdAt: true,
            user: { select: { fullName: true } },
            _count: { select: { items: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: PREPARING_PREVIEW_LIMIT,
        }),
        this.prisma.order.findMany({
          where: { shopId, createdAt: { gte: sevenDaysAgo, lte: now } },
          select: { createdAt: true },
        }),
        this.prisma.inventory.findMany({
          where: { product: { shopId } },
          select: { productId: true, quantity: true, reservedQuantity: true },
        }),
      ]);

    const dailyCounts = new Map<string, number>();
    for (let i = 0; i < DASHBOARD_DAYS; i += 1) {
      dailyCounts.set(dateKey(addDays(sevenDaysAgo, i)), 0);
    }
    for (const row of dailyRows) {
      const key = dateKey(row.createdAt);
      if (dailyCounts.has(key)) dailyCounts.set(key, (dailyCounts.get(key) ?? 0) + 1);
    }

    const ordersByStatus = emptyStatusCounts();
    for (const row of statusRows) {
      if (row.status in ordersByStatus) ordersByStatus[row.status] = row._count;
    }

    const lowStock = inventoryRows.filter(
      (row) => Math.max(0, row.quantity - row.reservedQuantity) <= LOW_STOCK_THRESHOLD,
    );

    return {
      shop: { id: shop.id, name: shop.name, slug: shop.slug },
      kpis: {
        preparingOrders: preparingCount,
        shippingOrders: shippingCount,
        lowStockProducts: lowStock.length,
        monthlyOrders: monthlyCount,
      },
      dailyOrders: [...dailyCounts.entries()].map(([date, orders]) => ({ date, orders })),
      ordersByStatus,
      preparingOrders: recentOrders.map((order) => ({
        id: order.id,
        orderCode: order.orderCode,
        createdAt: order.createdAt.toISOString(),
        customerName: order.user.fullName,
        itemCount: order._count.items,
      })),
    };
  }
}
