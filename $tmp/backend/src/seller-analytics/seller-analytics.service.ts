import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { serializeDecimal } from '../common/serializers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ShopsService } from '../shops/shops.service.js';

export type AnalyticsPeriod = '7d' | '30d' | 'all';

export type SellerAnalyticsResponse = {
  shop: { id: string; name: string; slug: string };
  period: { from: string | null; to: string; preset: AnalyticsPeriod };
  totals: { gmv: string; platformFee: string; netRevenue: string };
  dailyNetRevenue: { date: string; netRevenue: string }[];
  topProducts: {
    productId: string;
    productName: string;
    quantitySold: number;
    revenue: string;
  }[];
};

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

export function resolveAnalyticsPeriod(
  period: string | undefined,
  now = new Date(),
): { preset: AnalyticsPeriod; from: Date | null; to: Date } {
  const preset = period ?? '30d';
  if (preset === 'all') return { preset, from: null, to: now };
  if (preset !== '7d' && preset !== '30d') {
    throw new BadRequestException(`Invalid period: ${preset}`);
  }

  const days = preset === '7d' ? 7 : 30;
  return {
    preset,
    from: startOfDay(addDays(now, -(days - 1))),
    to: now,
  };
}

@Injectable()
export class SellerAnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shops: ShopsService,
  ) {}

  async get(
    userId: string,
    query: { period?: string },
  ): Promise<SellerAnalyticsResponse> {
    const shop = await this.shops.requireShopByOwnerId(userId);
    const { preset, from, to } = resolveAnalyticsPeriod(query.period);

    const rows = await this.prisma.sellerSettlement.findMany({
      where: {
        shopId: shop.id,
        status: { in: ['PENDING', 'READY', 'SETTLED'] },
        order: {
          status: { not: 'CANCELLED' },
          payment: { status: 'SUCCESS' },
          ...(from == null ? {} : { createdAt: { gte: from, lte: to } }),
        },
      },
      select: {
        grossAmount: true,
        platformFee: true,
        sellerAmount: true,
        order: {
          select: {
            createdAt: true,
            items: {
              select: {
                productId: true,
                productName: true,
                quantity: true,
                subtotal: true,
              },
            },
          },
        },
      },
    });

    let gmv = new Prisma.Decimal(0);
    let platformFee = new Prisma.Decimal(0);
    let netRevenue = new Prisma.Decimal(0);
    const daily = new Map<string, Prisma.Decimal>();
    const products = new Map<
      string,
      { productName: string; quantitySold: number; revenue: Prisma.Decimal }
    >();

    if (from != null) {
      const days = preset === '7d' ? 7 : 30;
      for (let index = 0; index < days; index += 1) {
        daily.set(dateKey(addDays(from, index)), new Prisma.Decimal(0));
      }
    }

    let earliestOrderDate: Date | null = null;
    for (const row of rows) {
      gmv = gmv.plus(row.grossAmount);
      platformFee = platformFee.plus(row.platformFee);
      netRevenue = netRevenue.plus(row.sellerAmount);

      const orderDate = row.order.createdAt;
      if (earliestOrderDate == null || orderDate < earliestOrderDate) earliestOrderDate = orderDate;
      const key = dateKey(orderDate);
      daily.set(key, (daily.get(key) ?? new Prisma.Decimal(0)).plus(row.sellerAmount));

      for (const item of row.order.items) {
        const current = products.get(item.productId);
        if (current == null) {
          products.set(item.productId, {
            productName: item.productName,
            quantitySold: item.quantity,
            revenue: new Prisma.Decimal(item.subtotal),
          });
        } else {
          current.quantitySold += item.quantity;
          current.revenue = current.revenue.plus(item.subtotal);
        }
      }
    }

    const dailyNetRevenue = [...daily.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, amount]) => ({ date, netRevenue: serializeDecimal(amount) }));

    const topProducts = [...products.entries()]
      .sort((left, right) => {
        const revenueOrder = right[1].revenue.comparedTo(left[1].revenue);
        return revenueOrder !== 0 ? revenueOrder : right[1].quantitySold - left[1].quantitySold;
      })
      .slice(0, 5)
      .map(([productId, product]) => ({
        productId,
        productName: product.productName,
        quantitySold: product.quantitySold,
        revenue: serializeDecimal(product.revenue),
      }));

    return {
      shop: { id: shop.id, name: shop.name, slug: shop.slug },
      period: {
        from: from?.toISOString() ?? earliestOrderDate?.toISOString() ?? null,
        to: to.toISOString(),
        preset,
      },
      totals: {
        gmv: serializeDecimal(gmv),
        platformFee: serializeDecimal(platformFee),
        netRevenue: serializeDecimal(netRevenue),
      },
      dailyNetRevenue,
      topProducts,
    };
  }
}
