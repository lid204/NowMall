import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { FeeService } from './fee.service.js';

describe('FeeService (financial formulas)', () => {
  const svc = new FeeService();

  it('default fee rate is 0.05 (5%)', () => {
    expect(svc.feeRate().toString()).toBe('0.05');
  });

  it('reads PLATFORM_FEE_RATE from env', () => {
    const orig = process.env.PLATFORM_FEE_RATE;
    process.env.PLATFORM_FEE_RATE = '0.08';
    expect(svc.feeRate().toString()).toBe('0.08');
    process.env.PLATFORM_FEE_RATE = orig ?? '';
  });

  it('G: sellerGross = productAmount - sellerDiscount (admin not subtracted)', () => {
    const r = svc.calc({
      productAmount: new Prisma.Decimal('500000'),
      sellerDiscount: new Prisma.Decimal('50000'),
      adminDiscount: new Prisma.Decimal('30000'),
      shippingFee: new Prisma.Decimal('30000'),
      shippingDiscount: new Prisma.Decimal('0'),
    });
    expect(r.sellerGross.toString()).toBe('450000');
  });

  it('H: customerPaid = productAmount - sellerDiscount - adminDiscount + shippingFee - shippingDiscount', () => {
    const r = svc.calc({
      productAmount: new Prisma.Decimal('500000'),
      sellerDiscount: new Prisma.Decimal('50000'),
      adminDiscount: new Prisma.Decimal('30000'),
      shippingFee: new Prisma.Decimal('30000'),
      shippingDiscount: new Prisma.Decimal('30000'),
    });
    expect(r.customerPaid.toString()).toBe('420000');
  });
});
