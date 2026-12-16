import { Prisma } from '@prisma/client';

export type ProductPricingFields = {
  price: Prisma.Decimal;
  discountPercent?: number | null;
  discountEndsAt?: Date | null;
};

export type EffectiveProductPricing = {
  originalPrice: Prisma.Decimal;
  finalPrice: Prisma.Decimal;
  discountPercent: number;
  discountEndsAt: Date | null;
};

/**
 * The single source of truth for effective product pricing.
 * Expired discounts are projected as zero without mutating the database.
 */
export function calculateProductPricing(
  product: ProductPricingFields,
  now: Date = new Date(),
): EffectiveProductPricing {
  const configuredPercent = product.discountPercent ?? 0;
  const configuredEnd = product.discountEndsAt ?? null;
  const active =
    configuredPercent > 0 && (configuredEnd == null || configuredEnd.getTime() > now.getTime());

  if (!active) {
    return {
      originalPrice: product.price,
      finalPrice: product.price,
      discountPercent: 0,
      discountEndsAt: null,
    };
  }

  // Positive half-up integer rounding is the exact Decimal equivalent of
  // Math.round(price * (100 - percent) / 100), without binary float drift.
  const finalPrice = product.price
    .mul(100 - configuredPercent)
    .div(100)
    .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);

  return {
    originalPrice: product.price,
    finalPrice,
    discountPercent: configuredPercent,
    discountEndsAt: configuredEnd,
  };
}

export function serializeProductWithPricing<T extends ProductPricingFields>(
  product: T,
  now: Date = new Date(),
): Omit<T, 'price' | 'discountPercent' | 'discountEndsAt'> & {
  price: string;
  discountPercent: number;
  discountEndsAt: string | null;
  finalPrice: string;
} {
  const pricing = calculateProductPricing(product, now);
  return {
    ...product,
    price: pricing.originalPrice.toFixed(2),
    discountPercent: pricing.discountPercent,
    discountEndsAt: pricing.discountEndsAt?.toISOString() ?? null,
    finalPrice: pricing.finalPrice.toFixed(2),
  };
}
