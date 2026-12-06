import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { serializeDecimal } from '../common/serializers.js';
import { PrismaService } from '../prisma/prisma.service.js';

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

function resolveDateRange(
  period: string | undefined,
  from: string | undefined,
  to: string | undefined,
): { gte: Date; lte: Date; preset: string } {
  const p = period ?? '30d';
  const now = new Date();
  if (p === 'today') return { gte: startOfDay(now), lte: endOfDay(now), preset: 'today' };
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

function toDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class AdminFinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(query: { period?: string; from?: string; to?: string }) {
    const { gte, lte, preset } = resolveDateRange(query.period, query.from, query.to);

    const [users, sellers, shops, products, orders, ordersSuccess, feeAgg, settlementAgg, txnGroups, paymentsAgg] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: 'SELLER' } }),
      this.prisma.shop.count(),
      this.prisma.product.count(),
      this.prisma.order.count({ where: { createdAt: { gte, lte } } }),
      this.prisma.order.count({ where: { createdAt: { gte, lte }, status: { not: 'CANCELLED' } } }),
      this.prisma.platformFee.aggregate({
        _sum: { feeAmount: true },
        where: { order: { createdAt: { gte, lte } } },
      }),
      this.prisma.sellerSettlement.aggregate({
        _sum: { sellerAmount: true, platformFee: true, grossAmount: true },
        _count: true,
        where: { createdAt: { gte, lte } },
      }),
      this.prisma.financialTransaction.groupBy({
        by: ['type'],
        _sum: { amount: true },
        _count: true,
        where: { createdAt: { gte, lte } },
      }),
      this.prisma.payment.aggregate({
        _sum: { amount: true },
        where: { status: 'SUCCESS', createdAt: { gte, lte } },
      }),
    ]);

    const [settlementStatusGroups, orderSeriesRows, financeTxns, fees, settlements] = await Promise.all([
      this.prisma.sellerSettlement.groupBy({ by: ['status'], _count: true, where: { createdAt: { gte, lte } } }),
      this.prisma.order.findMany({
        where: { createdAt: { gte, lte }, status: { not: 'CANCELLED' } },
        select: { createdAt: true, totalAmount: true },
      }),
      this.prisma.financialTransaction.count({ where: { createdAt: { gte, lte } } }),
      this.prisma.platformFee.count({ where: { createdAt: { gte, lte } } }),
      this.prisma.sellerSettlement.count({ where: { createdAt: { gte, lte } } }),
    ]);

    const settlementByStatus: Record<string, number> = { PENDING: 0, READY: 0, SETTLED: 0 };
    for (const g of settlementStatusGroups) settlementByStatus[g.status] = g._count;

    const seriesMap = new Map<string, Prisma.Decimal>();
    for (const r of orderSeriesRows) {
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

    // Shipping subsidy and admin expense from financial transactions
    const txnByType: Record<string, { sum: string; count: number }> = {};
    for (const g of txnGroups) {
      txnByType[g.type] = {
        sum: serializeDecimal(g._sum.amount ?? 0),
        count: g._count,
      };
    }

    return {
      period: { from: gte.toISOString(), to: lte.toISOString(), preset },
      counts: { users, sellers, shops, products, orders, ordersSuccess },
      finance: {
        grossProductAmount: serializeDecimal(settlementAgg._sum.grossAmount ?? 0),
        customerPaid: serializeDecimal(paymentsAgg._sum.amount ?? 0),
        platformFee: serializeDecimal(feeAgg._sum.feeAmount ?? 0),
        sellerSettlement: serializeDecimal(settlementAgg._sum.sellerAmount ?? 0),
        adminExpense: txnByType.DISCOUNT_ADMIN?.sum ?? '0.00',
        shippingSubsidy: txnByType.SHIPPING_SUBSIDY?.sum ?? '0.00',
      },
      transactionsByType: txnByType,
      settlementsByStatus: settlementByStatus,
      financeCounts: { financeTxns, fees, settlements },
      series,
    };
  }

  async listTransactions(query: { page?: number; limit?: number; type?: string }) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(50, Math.max(1, query.limit ?? 20));
    const where: Prisma.FinancialTransactionWhereInput = query.type ? { type: query.type as never } : {};
    const [rows, total] = await Promise.all([
      this.prisma.financialTransaction.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.financialTransaction.count({ where }),
    ]);
    const data = rows.map((r) => ({ ...r, amount: serializeDecimal(r.amount) }));
    return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async listFees(query: { page?: number; limit?: number }) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(50, Math.max(1, query.limit ?? 20));
    const [rows, total] = await Promise.all([
      this.prisma.platformFee.findMany({ orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.platformFee.count(),
    ]);
    const data = rows.map((r) => ({
      ...r,
      feeAmount: serializeDecimal(r.feeAmount),
      calculationBase: serializeDecimal(r.calculationBase),
      feeRate: r.feeRate.toString(),
    }));
    return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async listSettlements(query: { page?: number; limit?: number; status?: string }) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(50, Math.max(1, query.limit ?? 20));
    const where: Prisma.SellerSettlementWhereInput = query.status ? { status: query.status as never } : {};
    const [rows, total] = await Promise.all([
      this.prisma.sellerSettlement.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.sellerSettlement.count({ where }),
    ]);
    const data = rows.map((r) => ({
      ...r,
      grossAmount: serializeDecimal(r.grossAmount),
      sellerDiscount: serializeDecimal(r.sellerDiscount),
      adminDiscount: serializeDecimal(r.adminDiscount),
      platformFee: serializeDecimal(r.platformFee),
      sellerAmount: serializeDecimal(r.sellerAmount),
    }));
    return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async settleSettlement(id: string) {
    const s = await this.prisma.sellerSettlement.findUnique({ where: { id } });
    if (!s) throw new BadRequestException('Settlement not found');
    if (s.status !== 'READY') throw new BadRequestException('Only READY settlements can be SETTLED');
    const updated = await this.prisma.sellerSettlement.update({ where: { id }, data: { status: 'SETTLED' } });
    return { ...updated, grossAmount: serializeDecimal(updated.grossAmount), sellerAmount: serializeDecimal(updated.sellerAmount) };
  }

  async getOrderFinance(orderId: string) {
    const [order, txns, fee, settlement] = await Promise.all([
      this.prisma.order.findUnique({ where: { id: orderId } }),
      this.prisma.financialTransaction.findMany({ where: { orderId } }),
      this.prisma.platformFee.findUnique({ where: { orderId } }),
      this.prisma.sellerSettlement.findUnique({ where: { orderId } }),
    ]);
    if (!order) throw new BadRequestException('Order not found');
    return {
      order: {
        ...order,
        productAmount: safeDecimal(order.productAmount),
        sellerDiscountAmount: safeDecimal(order.sellerDiscountAmount),
        adminDiscountAmount: safeDecimal(order.adminDiscountAmount),
        shippingFee: safeDecimal(order.shippingFee),
        shippingDiscountAmount: safeDecimal(order.shippingDiscountAmount),
        customerPaidAmount: safeDecimal(order.customerPaidAmount),
        subtotal: serializeDecimal(order.subtotal),
        totalAmount: serializeDecimal(order.totalAmount),
      },
      transactions: txns.map((t) => ({ ...t, amount: serializeDecimal(t.amount) })),
      platformFee: fee ? { ...fee, feeAmount: serializeDecimal(fee.feeAmount), calculationBase: serializeDecimal(fee.calculationBase), feeRate: fee.feeRate.toString() } : null,
      settlement: settlement ? { ...settlement, grossAmount: serializeDecimal(settlement.grossAmount), sellerAmount: serializeDecimal(settlement.sellerAmount) } : null,
      // Reconciliation: sum of financial amounts vs order snapshot
      reconciliation: (() => {
        const sumTxns = txns.reduce((s, t) => s.plus(new Prisma.Decimal(t.amount as unknown as string)), new Prisma.Decimal(0));
        return { sumTxnAmount: serializeDecimal(sumTxns) };
      })(),
    };
  }
}

function safeDecimal(v: unknown): string | null {
  if (v == null) return null;
  return serializeDecimal(v as Prisma.Decimal | string | number);
}
