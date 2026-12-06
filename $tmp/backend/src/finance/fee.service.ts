import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * LOCKED RULE 1.1-1.4: Financial formulas.
 * - sellerGross = productAmount - sellerDiscountAmount (admin not subtracted)
 * - platformFee = sellerGross * rate (default 0.05 via PLATFORM_FEE_RATE)
 * - sellerSettlement = sellerGross - platformFee
 * - customerPaid = productAmount - sellerDiscount - adminDiscount + shippingFee - shippingDiscount
 */
@Injectable()
export class FeeService {
  feeRate(): Prisma.Decimal {
    const raw = process.env.PLATFORM_FEE_RATE?.trim();
    const n = raw != null && raw !== '' ? Number(raw) : 0.05;
    if (!Number.isFinite(n) || n < 0 || n > 1) return new Prisma.Decimal(0.05);
    return new Prisma.Decimal(n);
  }

  calc(args: {
    productAmount: Prisma.Decimal;
    sellerDiscount: Prisma.Decimal;
    adminDiscount: Prisma.Decimal;
    shippingFee: Prisma.Decimal;
    shippingDiscount: Prisma.Decimal;
  }): {
    sellerGross: Prisma.Decimal;
    platformFee: Prisma.Decimal;
    sellerSettlement: Prisma.Decimal;
    customerPaid: Prisma.Decimal;
  } {
    const sellerGross = args.productAmount.minus(args.sellerDiscount);
    const platformFee = sellerGross.mul(this.feeRate());
    const sellerSettlement = sellerGross.minus(platformFee);
    const customerPaid = args.productAmount
      .minus(args.sellerDiscount)
      .minus(args.adminDiscount)
      .plus(args.shippingFee)
      .minus(args.shippingDiscount);
    return { sellerGross, platformFee, sellerSettlement, customerPaid };
  }
}
