import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Creates FinancialTransaction rows — idempotent via @@unique([paymentId, orderId, type]).
 * Uses createMany skipDuplicates semantics via findFirst check.
 */
@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Idempotent: create or ignore FinancialTransaction for (paymentId, orderId, type). */
  private async upsertOnce(args: {
    paymentId: string;
    orderId: string;
    type: string;
    amount: Prisma.Decimal;
    reference?: string | null;
  }): Promise<void> {
    const existing = await this.prisma.financialTransaction.findFirst({
      where: { paymentId: args.paymentId, orderId: args.orderId, type: args.type as 'PAYMENT_RECEIVED' | 'PLATFORM_FEE' | 'SELLER_SETTLEMENT' | 'DISCOUNT_SELLER' | 'DISCOUNT_ADMIN' | 'SHIPPING_FEE' | 'SHIPPING_SUBSIDY' },
    });
    if (existing) return;
    try {
      await this.prisma.financialTransaction.create({
        data: {
          id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
          paymentId: args.paymentId,
          orderId: args.orderId,
          type: args.type as never,
          amount: args.amount,
          status: 'COMPLETED',
          reference: args.reference ?? null,
        },
      });
    } catch {
      // Unique constraint race — ignore
    }
  }

  /**
   * Called after orders are created from payment SUCCESS — per-shop.
   * Creates: PAYMENT_RECEIVED per order, PLATFORM_FEE, SELLER_SETTLEMENT,
   *          DISCOUNT_SELLER/ADMIN, SHIPPING_FEE/SUBSIDY as applicable.
   * All in parallel after snapshot finalization.
   */
  async financialTxnsForShop(args: {
    paymentId: string;
    orderId: string;
    productAmount: Prisma.Decimal;
    sellerDiscount: Prisma.Decimal;
    adminDiscount: Prisma.Decimal;
    shippingFee: Prisma.Decimal;
    shippingDiscount: Prisma.Decimal;
    customerPaid: Prisma.Decimal;
    platformFee: Prisma.Decimal;
  }): Promise<void> {
    const tasks: Promise<void>[] = [
      this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'PAYMENT_RECEIVED', amount: args.customerPaid }),
      this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'SELLER_SETTLEMENT', amount: args.productAmount.minus(args.sellerDiscount).minus(args.platformFee) }),
    ];
    if (args.sellerDiscount.gt(0)) tasks.push(this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'DISCOUNT_SELLER', amount: args.sellerDiscount }));
    if (args.adminDiscount.gt(0)) tasks.push(this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'DISCOUNT_ADMIN', amount: args.adminDiscount }));
    if (args.shippingFee.gt(0)) tasks.push(this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'SHIPPING_FEE', amount: args.shippingFee }));
    if (args.shippingDiscount.gt(0)) tasks.push(this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'SHIPPING_SUBSIDY', amount: args.shippingDiscount }));
    if (args.platformFee.gt(0)) tasks.push(this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'PLATFORM_FEE', amount: args.platformFee }));
    await Promise.all(tasks);
  }
}
