import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { calculateProductPricing, serializeProductWithPricing } from './product-pricing.js';

const now = new Date('2026-12-16T12:00:00.000Z');

function product(discountPercent: number, discountEndsAt: Date | null, price = '1001.00') {
  return { id: 'p1', price: new Prisma.Decimal(price), discountPercent, discountEndsAt };
}

describe('calculateProductPricing', () => {
  it('keeps the original price for zero percent', () => {
    const result = calculateProductPricing(product(0, null), now);
    expect(result.discountPercent).toBe(0);
    expect(result.finalPrice.toFixed(2)).toBe('1001.00');
    expect(result.discountEndsAt).toBeNull();
  });

  it('applies a non-expiring discount using positive half-up integer rounding', () => {
    const result = calculateProductPricing(product(50, null), now);
    expect(result.discountPercent).toBe(50);
    expect(result.finalPrice.toFixed(2)).toBe('501.00');
  });

  it('applies a discount ending in the future', () => {
    const end = new Date('2026-12-16T12:00:01.000Z');
    const result = calculateProductPricing(product(10, end, '1999.00'), now);
    expect(result.finalPrice.toFixed(2)).toBe('1799.00');
    expect(result.discountEndsAt).toEqual(end);
  });

  it('expires exactly at the configured boundary', () => {
    const result = calculateProductPricing(product(10, now), now);
    expect(result.discountPercent).toBe(0);
    expect(result.discountEndsAt).toBeNull();
    expect(result.finalPrice.toFixed(2)).toBe('1001.00');
  });

  it('serializes effective values without mutating the source', () => {
    const source = product(20, new Date('2026-12-16T11:59:59.000Z'));
    const json = serializeProductWithPricing(source, now);
    expect(json).toMatchObject({
      id: 'p1',
      price: '1001.00',
      discountPercent: 0,
      discountEndsAt: null,
      finalPrice: '1001.00',
    });
    expect(source.discountPercent).toBe(20);
  });
});
