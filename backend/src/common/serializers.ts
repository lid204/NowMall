import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Parse a price input string into Prisma.Decimal, validating > 0 with ≤ 2 decimals. */
export function parsePrice(value: string): Prisma.Decimal {
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) {
    throw new BadRequestException('Price must be a positive number with at most 2 decimals');
  }
  const decimal = new Prisma.Decimal(value.trim());
  if (decimal.lte(0)) {
    throw new BadRequestException('Price must be greater than 0');
  }
  return decimal;
}

/** Serialize a Prisma Decimal to a consistent string (2 decimals). */
export function serializeDecimal(value: Prisma.Decimal | string | number): string {
  const decimal = value instanceof Prisma.Decimal ? value : new Prisma.Decimal(value);
  return decimal.toFixed(2);
}

type WithPrice = { price: Prisma.Decimal };
type WithQuantity = { quantity: number; reservedQuantity: number };

export function toProductJson<T extends WithPrice>(product: T): Omit<T, 'price'> & { price: string } {
  return { ...product, price: serializeDecimal(product.price) };
}

export function availableQuantity(inventory: WithQuantity | null | undefined): number {
  if (inventory == null) return 0;
  return Math.max(0, inventory.quantity - inventory.reservedQuantity);
}
