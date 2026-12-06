import { Injectable } from '@nestjs/common';

/**
 * Single shipping calculation function for Phase 7 (LOCKED RULE 1.5 + 1.6).
 * - distanceKm nullable — if null/undefined treated as 0 (fallback).
 * - fee: < 20km → 30_000, >= 20km: 30000 + ceil((d - 20) / 10) * 10_000
 *   Examples: 5→30k, 20→30k, 21→40k, 29→40k, 30→40k, 31→50k
 * - discount (freeship promotion): if freeship=true, shippingDiscount = fee (customer pays 0), NowMall subsidy = fee.
 * - NEVER hard-code this formula elsewhere — all callers must use this service.
 */
@Injectable()
export class ShippingService {
  static readonly BASE_FEE = 30_000;
  static readonly THRESHOLD_KM = 20;
  static readonly STEP_KM = 10;
  static readonly STEP_FEE = 10_000;

  /** Pure shipping fee from distance (VND as number, safe for integer range < 10M). */
  calcFee(distanceKm?: number | null): number {
    const d = distanceKm ?? 0;
    if (d < ShippingService.THRESHOLD_KM) return ShippingService.BASE_FEE;
    const extra = d - ShippingService.THRESHOLD_KM;
    const steps = Math.ceil(extra / ShippingService.STEP_KM);
    return ShippingService.BASE_FEE + steps * ShippingService.STEP_FEE;
  }

  /**
   * Full shipping breakdown used by checkout/order snapshot.
   * @returns { shippingFee, shippingDiscountAmount, customerShippingPaid, shippingSubsidy }
   *  - shippingSubsidy = amount NowMall funds (equals discount when freeship).
   */
  calc(distanceKm: number | null | undefined, freeship: boolean): {
    shippingFee: number;
    shippingDiscountAmount: number;
    customerShippingPaid: number;
    shippingSubsidy: number;
  } {
    const shippingFee = this.calcFee(distanceKm);
    const shippingDiscountAmount = freeship ? shippingFee : 0;
    const customerShippingPaid = shippingFee - shippingDiscountAmount;
    const shippingSubsidy = shippingDiscountAmount; // funded by NowMall
    return { shippingFee, shippingDiscountAmount, customerShippingPaid, shippingSubsidy };
  }
}
