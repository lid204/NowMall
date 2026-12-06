import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { serializeDecimal } from '../common/serializers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminReportsPeriod } from './dto/reports-query.dto.js';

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

function resolvePeriod(period: AdminReportsPeriod | undefined, now = new Date()) {
  const preset = period ?? '30d';
  if (preset === 'all') return { preset, from: null, to: now };
  const days = preset === '7d' ? 7 : 30;
  return { preset, from: startOfDay(addDays(now, -(days - 1))), to: now };
}

type DailyRow = {
  gmv: Prisma.Decimal;
  platformFee: Prisma.Decimal;
  completedWithdrawals: Prisma.Decimal;
};

function emptyDailyRow(): DailyRow {
  return {
    gmv: new Prisma.Decimal(0),
    platformFee: new Prisma.Decimal(0),
    completedWithdrawals: new Prisma.Decimal(0),
  };
}

@Injectable()
export class AdminReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(period?: AdminReportsPeriod) {
    const { preset, from, to } = resolvePeriod(period);
    const range = from == null ? { lte: to } : { gte: from, lte: to };
    const validOrderWhere = {
      status: { not: 'CANCELLED' as const },
      payment: { status: 'SUCCESS' as const },
      createdAt: range,
    };

    const [payments, settlements, wallets, withdrawals, items, inventories] = await Promise.all([
      this.prisma.payment.findMany({
        where: { status: 'SUCCESS', createdAt: range },
        select: { amount: true, createdAt: true },
      }),
      this.prisma.sellerSettlement.findMany({
        where: { order: validOrderWhere },
        select: { platformFee: true, order: { select: { createdAt: true } } },
      }),
      this.prisma.wallet.findMany({ select: { holdBalance: true, balance: true } }),
      this.prisma.withdrawalRequest.findMany({
        where: { status: 'COMPLETED', updatedAt: range },
        select: { amount: true, updatedAt: true },
      }),
      this.prisma.orderItem.findMany({
        where: { order: validOrderWhere },
        select: {
          productId: true,
          productName: true,
          quantity: true,
          subtotal: true,
          order: { select: { shop: { select: { id: true, name: true } } } },
        },
      }),
      this.prisma.inventory.findMany({
        where: { quantity: { gt: 0 } },
        select: {
          quantity: true,
          reservedQuantity: true,
          product: {
            select: {
              id: true,
              name: true,
              shop: { select: { id: true, name: true } },
            },
          },
        },
      }),
    ]);

    let gmv = new Prisma.Decimal(0);
    let platformFee = new Prisma.Decimal(0);
    let escrowBalance = new Prisma.Decimal(0);
    let availableSellerBalance = new Prisma.Decimal(0);
    let completedWithdrawals = new Prisma.Decimal(0);
    const daily = new Map<string, DailyRow>();

    if (from != null) {
      const days = preset === '7d' ? 7 : 30;
      for (let index = 0; index < days; index += 1) {
        daily.set(dateKey(addDays(from, index)), emptyDailyRow());
      }
    }

    for (const payment of payments) {
      gmv = gmv.plus(payment.amount);
      const key = dateKey(payment.createdAt);
      const row = daily.get(key) ?? emptyDailyRow();
      row.gmv = row.gmv.plus(payment.amount);
      daily.set(key, row);
    }
    for (const settlement of settlements) {
      platformFee = platformFee.plus(settlement.platformFee);
      const createdAt = settlement.order?.createdAt;
      if (createdAt == null) continue;
      const key = dateKey(createdAt);
      const row = daily.get(key) ?? emptyDailyRow();
      row.platformFee = row.platformFee.plus(settlement.platformFee);
      daily.set(key, row);
    }
    for (const wallet of wallets) {
      escrowBalance = escrowBalance.plus(wallet.holdBalance);
      availableSellerBalance = availableSellerBalance.plus(wallet.balance);
    }
    for (const withdrawal of withdrawals) {
      completedWithdrawals = completedWithdrawals.plus(withdrawal.amount);
      const key = dateKey(withdrawal.updatedAt);
      const row = daily.get(key) ?? emptyDailyRow();
      row.completedWithdrawals = row.completedWithdrawals.plus(withdrawal.amount);
      daily.set(key, row);
    }

    const soldProductIds = new Set<string>();
    const products = new Map<
      string,
      {
        productName: string;
        shop: { id: string; name: string };
        quantitySold: number;
        revenue: Prisma.Decimal;
      }
    >();
    for (const item of items) {
      const productId = item.productId?.trim();
      const shop = item.order?.shop;
      if (productId == null || productId === '' || shop?.id == null) continue;
      soldProductIds.add(productId);
      const current = products.get(productId);
      if (current == null) {
        products.set(productId, {
          productName: item.productName?.trim() || 'Sản phẩm không xác định',
          shop: {
            id: shop.id,
            name: shop.name?.trim() || 'Cửa hàng không xác định',
          },
          quantitySold: item.quantity,
          revenue: new Prisma.Decimal(item.subtotal),
        });
      } else {
        current.quantitySold += item.quantity;
        current.revenue = current.revenue.plus(item.subtotal);
      }
    }

    const topProducts = [...products.entries()]
      .sort((left, right) => {
        const revenueOrder = right[1].revenue.comparedTo(left[1].revenue);
        return revenueOrder !== 0 ? revenueOrder : right[1].quantitySold - left[1].quantitySold;
      })
      .slice(0, 10)
      .map(([productId, product]) => ({
        productId,
        productName: product.productName,
        shop: product.shop,
        quantitySold: product.quantitySold,
        revenue: serializeDecimal(product.revenue),
      }));

    const slowMovingProducts = inventories
      .filter((inventory) => inventory.product?.id != null && inventory.product.shop?.id != null)
      .map((inventory) => ({
        productId: inventory.product?.id ?? '',
        productName: inventory.product?.name?.trim() || 'Sản phẩm không xác định',
        shop: {
          id: inventory.product?.shop?.id ?? '',
          name: inventory.product?.shop?.name?.trim() || 'Cửa hàng không xác định',
        },
        quantity: inventory.quantity,
        reservedQuantity: inventory.reservedQuantity,
        availableQuantity: Math.max(0, inventory.quantity - inventory.reservedQuantity),
      }))
      .filter((inventory) => inventory.availableQuantity > 0 && !soldProductIds.has(inventory.productId))
      .sort((left, right) => right.availableQuantity - left.availableQuantity);

    return {
      period: {
        preset,
        from: from?.toISOString() ?? null,
        to: to.toISOString(),
      },
      cashflow: {
        gmv: serializeDecimal(gmv),
        escrowBalance: serializeDecimal(escrowBalance),
        availableSellerBalance: serializeDecimal(availableSellerBalance),
        completedWithdrawals: serializeDecimal(completedWithdrawals),
        platformFee: serializeDecimal(platformFee),
      },
      dailyCashflow: [...daily.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([date, row]) => ({
          date,
          gmv: serializeDecimal(row.gmv),
          platformFee: serializeDecimal(row.platformFee),
          completedWithdrawals: serializeDecimal(row.completedWithdrawals),
        })),
      topProducts,
      slowMovingProducts,
    };
  }
}
