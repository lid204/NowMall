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
  private async upsertOnce(
    args: {
      paymentId: string;
      orderId: string;
      type: string;
      amount: Prisma.Decimal;
      reference?: string | null;
    },
    client: unknown = this.prisma,
  ): Promise<void> {
    const c = client as PrismaService;
    const existing = await c.financialTransaction.findFirst({
      where: { paymentId: args.paymentId, orderId: args.orderId, type: args.type as 'PAYMENT_RECEIVED' | 'PLATFORM_FEE' | 'SELLER_SETTLEMENT' | 'DISCOUNT_SELLER' | 'DISCOUNT_ADMIN' | 'SHIPPING_FEE' | 'SHIPPING_SUBSIDY' },
    });
    if (existing) return;
    try {
      await c.financialTransaction.create({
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
    } catch (error: unknown) {
      // Concurrent callbacks may race on the unique
      // (paymentId, orderId, type) key. That duplicate is the only expected
      // idempotency outcome; every other database failure must abort the
      // surrounding payment transaction so no financial write is lost.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return;
      }
      throw error;
    }
  }

  /**
   * Called after orders are created from payment SUCCESS — per-shop.
   * Creates: PAYMENT_RECEIVED per order, PLATFORM_FEE, SELLER_SETTLEMENT,
   *          DISCOUNT_SELLER/ADMIN, SHIPPING_FEE/SUBSIDY as applicable.
   * All in parallel after snapshot finalization.
   */
  async financialTxnsForShop(
    args: {
      paymentId: string;
      orderId: string;
      productAmount: Prisma.Decimal;
      sellerDiscount: Prisma.Decimal;
      adminDiscount: Prisma.Decimal;
      shippingFee: Prisma.Decimal;
      shippingDiscount: Prisma.Decimal;
      customerPaid: Prisma.Decimal;
      platformFee: Prisma.Decimal;
    },
    client?: unknown,
  ): Promise<void> {
    const tasks: Promise<void>[] = [
      this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'PAYMENT_RECEIVED', amount: args.customerPaid }, client),
      this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'SELLER_SETTLEMENT', amount: args.productAmount.minus(args.sellerDiscount).minus(args.platformFee) }, client),
    ];
    if (args.sellerDiscount.gt(0)) tasks.push(this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'DISCOUNT_SELLER', amount: args.sellerDiscount }, client));
    if (args.adminDiscount.gt(0)) tasks.push(this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'DISCOUNT_ADMIN', amount: args.adminDiscount }, client));
    if (args.shippingFee.gt(0)) tasks.push(this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'SHIPPING_FEE', amount: args.shippingFee }, client));
    if (args.shippingDiscount.gt(0)) tasks.push(this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'SHIPPING_SUBSIDY', amount: args.shippingDiscount }, client));
    if (args.platformFee.gt(0)) tasks.push(this.upsertOnce({ paymentId: args.paymentId, orderId: args.orderId, type: 'PLATFORM_FEE', amount: args.platformFee }, client));
    await Promise.all(tasks);
  }

  /** Repair path: for an existing order snapshot, ensure required finance records exist without duplicates. */
  async ensureFinanceForExistingOrder(
    args: {
      paymentId: string;
      orderId: string;
      shopId: string;
      snapshot: {
        productAmount?: string;
        sellerDiscountAmount?: string;
        adminDiscountAmount?: string;
        shippingFee?: string;
        shippingDiscountAmount?: string;
        customerPaidAmount?: string;
      };
      feeRate: Prisma.Decimal;
    },
    client?: unknown,
  ): Promise<void> {
    const c = client as PrismaService | undefined;
    const readClient = c ?? this.prisma;

    const [existingPlatformFee, existingSettlement] = await Promise.all([
      readClient.platformFee.findUnique({ where: { orderId: args.orderId } }),
      readClient.sellerSettlement.findUnique({ where: { orderId: args.orderId } }),
    ]);

    const productAmount = new Prisma.Decimal(args.snapshot.productAmount ?? '0');
    const sellerDiscount = new Prisma.Decimal(args.snapshot.sellerDiscountAmount ?? '0');
    const adminDiscount = new Prisma.Decimal(args.snapshot.adminDiscountAmount ?? '0');
    const shippingFee = new Prisma.Decimal(args.snapshot.shippingFee ?? '30000');
    const shippingDiscount = new Prisma.Decimal(args.snapshot.shippingDiscountAmount ?? '0');
    const customerPaid = new Prisma.Decimal(args.snapshot.customerPaidAmount ?? '0');
    const sellerGross = productAmount.minus(sellerDiscount);
    const platformFee = sellerGross.mul(args.feeRate);
    const sellerAmount = sellerGross.minus(platformFee);

    if (!existingPlatformFee && platformFee.gt(0)) {
      await (c ?? this.prisma).platformFee.upsert({
        where: { orderId: args.orderId },
        create: {
          id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
          orderId: args.orderId,
          shopId: args.shopId,
          feeRate: args.feeRate,
          feeAmount: platformFee,
          calculationBase: sellerGross,
        },
        update: {},
      });
    }

    if (!existingSettlement) {
      await (c ?? this.prisma).sellerSettlement.upsert({
        where: { orderId: args.orderId },
        create: {
          id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
          shopId: args.shopId,
          orderId: args.orderId,
          grossAmount: sellerGross,
          sellerDiscount,
          adminDiscount,
          platformFee,
          sellerAmount,
          status: 'PENDING',
        },
        update: {},
      });
    }

    // Always re-ensure the finance ledger rows. Every type inside
    // `financialTxnsForShop` is `upsertOnce`-idempotent on
    // paymentId+orderId+type, so this is safe to run repeatedly and repairs
    // partial writes (e.g. an order with some ledger rows but a missing
    // SELLER_SETTLEMENT row would previously never be repaired, leaving the
    // seller's escrow hold permanently uncredited).
    await this.financialTxnsForShop(
      {
        paymentId: args.paymentId,
        orderId: args.orderId,
        productAmount,
        sellerDiscount,
        adminDiscount,
        shippingFee,
        shippingDiscount,
        customerPaid,
        platformFee,
      },
      client,
    );
  }
}
