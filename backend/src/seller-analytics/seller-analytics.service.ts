import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { serializeDecimal } from '../common/serializers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ShopsService } from '../shops/shops.service.js';

// ── Response types ──────────────────────────────────────────────────

export type SellerAnalyticsResponse = {
  shop: { id: string; name: string; slug: string };
  period: { from: string; to: string; preset: string };
  revenue: { total: string; series?: { date: string; revenue: string }[] };
  orders: { total: number; byStatus: Record<string, number> };
  products: {
    total: number;
    inventory: {
      totalQuantity: number;
      lowStock: number;
      lowStockItems: { productId: string; name: string; quantity: number }[];
    };
  };
  topProducts: { productId: string; productName: string; quantitySold: number; revenue: string }[];
};

// ── Date helpers ────────────────────────────────────────────────────

function startOfDay(d: Date): Date {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
}

function endOfDay(d: Date): Date {
  const r = new Date(d);
  r.setHours(23, 59, 59, 999);
  return r;
}

function toDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function resolveDateRange(
  period: string | undefined,
  from: string | undefined,
  to: string | undefined,
): { gte: Date; lte: Date; preset: string } {
  const p = period ?? '30d';
  const now = new Date();
  if (p === 'today') {
    return { gte: startOfDay(now), lte: endOfDay(now), preset: 'today' };
  }
  if (p === '7d') {
    const gte = new Date(now);
    gte.setDate(gte.getDate() - 7);
    return { gte: startOfDay(gte), lte: now, preset: '7d' };
  }
  if (p === '30d') {
    const gte = new Date(now);
    gte.setDate(gte.getDate() - 30);
    return { gte: startOfDay(gte), lte: now, preset: '30d' };
  }
  if (p === 'custom') {
    if (!from || !to) throw new BadRequestException('period=custom requires both from and to');
    const gte = new Date(from);
    const lte = endOfDay(new Date(to));
    if (Number.isNaN(gte.getTime()) || Number.isNaN(lte.getTime())) {
      throw new BadRequestException('Invalid date format for from/to');
    }
    if (gte > lte) throw new BadRequestException('from must be before to');
    return { gte, lte, preset: 'custom' };
  }
  throw new BadRequestException(`Invalid period: ${p}`);
}

// ── Service ─────────────────────────────────────────────────────────

const LOW_STOCK_THRESHOLD = 5;

@Injectable()
export class SellerAnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shops: ShopsService,
  ) {}

  async get(
    userId: string,
    query: { period?: string; from?: string; to?: string },
  ): Promise<SellerAnalyticsResponse> {
    const shop = await this.shops.requireShopByOwnerId(userId);
    const shopId = shop.id;
    const { gte, lte, preset } = resolveDateRange(query.period, query.from, query.to);

    // Filter for revenue/orders: shopId + not CANCELLED + date range
    const revenueWhere = {
      shopId,
      status: { not: 'CANCELLED' as const },
      createdAt: { gte, lte },
    };
    const ordersWhere = { shopId, createdAt: { gte, lte } };
    const ordersByStatusWhere = ordersWhere;

    const [
      revenueAgg,
      ordersTotal,
      ordersByStatus,
      productsTotal,
      inventorySum,
      lowStockItems,
      topRows,
      revenueRowsForSeries,
    ] = await Promise.all([
      this.prisma.order.aggregate({ where: revenueWhere, _sum: { totalAmount: true } }),
      this.prisma.order.count({ where: ordersWhere }),
      this.prisma.order.groupBy({ by: ['status'], where: ordersByStatusWhere, _count: true }),
      this.prisma.product.count({ where: { shopId } }),
      this.prisma.inventory.aggregate({
        where: { product: { shopId } },
        _sum: { quantity: true },
      }),
      this.prisma.inventory.findMany({
        where: { product: { shopId }, quantity: { lte: LOW_STOCK_THRESHOLD } },
        include: { product: { select: { name: true } } },
        take: 5,
        orderBy: { quantity: 'asc' },
      }),
      // Top products: group OrderItem by productId/productName where order belongs to shop and not cancelled
      // Use findMany + JS aggregation to stay compatible; fallback if groupBy relation filter unsupported.
      this.fetchTopProducts(shopId, gte, lte),
      this.prisma.order.findMany({
        where: revenueWhere,
        select: { totalAmount: true, createdAt: true },
      }),
    ]);

    const byStatus: Record<string, number> = {
      PREPARING: 0,
      PACKED: 0,
      SHIPPING: 0,
      ARRIVED: 0,
      DELIVERED: 0,
      CANCELLED: 0,
    };
    for (const g of ordersByStatus) {
      byStatus[g.status] = g._count;
    }

    // Revenue series: group by date key
    const seriesMap = new Map<string, Prisma.Decimal>();
    for (const r of revenueRowsForSeries) {
      const key = toDateKey(r.createdAt);
      const prev = seriesMap.get(key);
      const sum = prev != null
        ? new Prisma.Decimal(prev).plus(new Prisma.Decimal(r.totalAmount as unknown as string))
        : new Prisma.Decimal(r.totalAmount as unknown as string);
      seriesMap.set(key, sum);
    }
    const series = [...seriesMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, revenue]) => ({ date, revenue: serializeDecimal(revenue) }));

    return {
      shop: { id: shop.id, name: shop.name, slug: shop.slug },
      period: { from: gte.toISOString(), to: lte.toISOString(), preset },
      revenue: {
        total: serializeDecimal(revenueAgg._sum.totalAmount ?? 0),
        series,
      },
      orders: { total: ordersTotal, byStatus },
      products: {
        total: productsTotal,
        inventory: {
          totalQuantity: inventorySum._sum.quantity ?? 0,
          lowStock: lowStockItems.length,
          lowStockItems: lowStockItems.map((i) => ({
            productId: i.productId,
            name: (i.product as unknown as { name: string }).name,
            quantity: i.quantity,
          })),
        },
      },
      topProducts: topRows,
    };
  }

  private async fetchTopProducts(
    shopId: string,
    gte: Date,
    lte: Date,
  ): Promise<{ productId: string; productName: string; quantitySold: number; revenue: string }[]> {
    // Use OrderItem.groupBy with relation where — verify compatibility.
    // If unsupported, fallback to findMany + JS aggregation.
    try {
      const rows = await (
        this.prisma.orderItem.groupBy as unknown as (args: Record<string, unknown>) => Promise<Record<string, unknown>[]>
      )({
        by: ['productId', 'productName'],
        where: {
          order: { shopId, status: { not: 'CANCELLED' }, createdAt: { gte, lte } },
        },
        _sum: { quantity: true, subtotal: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 5,
      });
      return rows.map((r) => ({
        productId: r.productId as string,
        productName: r.productName as string,
        quantitySold: ((r._sum as Record<string, number>).quantity ?? 0) as number,
        revenue: serializeDecimal(((r._sum as Record<string, unknown>).subtotal as string | number | Prisma.Decimal) ?? 0),
      }));
    } catch {
      // Fallback: fetch OrderItems via join-like query
      const items = await this.prisma.orderItem.findMany({
        where: { order: { shopId, status: { not: 'CANCELLED' }, createdAt: { gte, lte } } },
        select: { productId: true, productName: true, quantity: true, subtotal: true },
      });
      const map = new Map<string, { productName: string; quantity: number; revenue: Prisma.Decimal }>();
      for (const it of items) {
        const cur = map.get(it.productId);
        const rev = new Prisma.Decimal(it.subtotal as unknown as string);
        if (cur) {
          cur.quantity += it.quantity;
          cur.revenue = cur.revenue.plus(rev);
        } else {
          map.set(it.productId, { productName: it.productName, quantity: it.quantity, revenue: rev });
        }
      }
      return [...map.entries()]
        .sort((a, b) => b[1].quantity - a[1].quantity)
        .slice(0, 5)
        .map(([productId, v]) => ({
          productId,
          productName: v.productName,
          quantitySold: v.quantity,
          revenue: serializeDecimal(v.revenue),
        }));
    }
  }
}
