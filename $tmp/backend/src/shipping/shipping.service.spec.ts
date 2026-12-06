import { describe, expect, it } from 'vitest';
import { ShippingService } from './shipping.service.js';

describe('ShippingService (LOCKED RULE 1.5 + 1.6)', () => {
  const svc = new ShippingService();

  it('A: freeship calculation — 5km → 30k, freeship true → customer pays 0', () => {
    const r = svc.calc(5, true);
    expect(r.shippingFee).toBe(30000);
    expect(r.shippingDiscountAmount).toBe(30000);
    expect(r.customerShippingPaid).toBe(0);
    expect(r.shippingSubsidy).toBe(30000);
  });

  it('B: boundary — 20km → 30k', () => {
    expect(svc.calcFee(20)).toBe(30000);
  });

  it('C: 21km / 29km / 30km → 40k', () => {
    expect(svc.calcFee(21)).toBe(40000);
    expect(svc.calcFee(29)).toBe(40000);
    expect(svc.calcFee(30)).toBe(40000);
  });

  it('D: 31km → 50k', () => {
    expect(svc.calcFee(31)).toBe(50000);
  });

  it('E: null distance → base fee 30k', () => {
    expect(svc.calcFee(null)).toBe(30000);
  });

  it('F: non-freeship — customer pays full fee', () => {
    const r = svc.calc(5, false);
    expect(r.shippingFee).toBe(30000);
    expect(r.shippingDiscountAmount).toBe(0);
    expect(r.customerShippingPaid).toBe(30000);
    expect(r.shippingSubsidy).toBe(0);
  });
});
