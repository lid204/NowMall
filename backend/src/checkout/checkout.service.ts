import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { availableQuantity, serializeDecimal } from '../common/serializers.js';
import { AddressesService, type AddressSnapshot } from '../addresses/addresses.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { calculateProductPricing } from '../products/product-pricing.js';
import { CartService } from '../cart/cart.service.js';
import { ShippingService } from '../shipping/shipping.service.js';

export type CheckoutItemIds = string[] | undefined;

export type CheckoutSummary = {
  items: {
    cartItemId: string;
    productId: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    product: { id: string; name: string; slug: string; image: string | null };
    shop: { id: string; name: string; slug: string };
  }[];
  shops: {
    shopId: string;
    shopName: string;
    subtotal: string;
    itemIds: string[];
    sellerDiscount: string;
    shippingFee: string;
    shippingDiscount: string;
    customerPaid: string;
  }[];
  subtotal: string;
  productAmount: string;
  sellerDiscountAmount: string;
  adminDiscountAmount: string;
  shippingFee: string;
  shippingDiscountAmount: string;
  customerPaidAmount: string;
  distanceKm: number | null;
  freeship: boolean;
  discountBearer: 'SELLER' | 'ADMIN' | null;
  promotionCode: string | null;
  total: string;
  itemCount: number;
  paymentMethod: 'VNPAY';
  /** Immutable copy of the delivery address captured at checkout time. */
  shippingAddress: AddressSnapshot | null;
};

/**
 * Checkout preparation — validates cart items against DB, recalculates all prices.
 * Phase 7: adds promotion/bearer, shipping (ShippingService), freeship subsidy.
 * Never accepts price/total from the client. Backend is source of truth (LOCKED RULE 1.7).
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cartService: CartService,
    private readonly shipping: ShippingService,
    private readonly addresses: AddressesService,
  ) {}

  async prepare(
    userId: string,
    itemIds?: CheckoutItemIds,
    promotionCode?: string,
    addressId?: string,
  ): Promise<CheckoutSummary> {
    const [cart, shippingAddress] = await Promise.all([
      this.cartService.ensureCart(userId),
      this.addresses.resolveForCheckout(userId, addressId),
    ]);

    const where: Prisma.CartItemWhereInput =
      itemIds != null && itemIds.length > 0
        ? { cartId: cart.id, id: { in: itemIds } }
        : { cartId: cart.id };

    const rows = await this.prisma.cartItem.findMany({
      where,
      include: {
        product: {
          include: {
            shop: { select: { id: true, name: true, slug: true, status: true, latitude: true, longitude: true } },
            images: { orderBy: { sortOrder: 'asc' }, take: 1 },
            inventory: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    if (itemIds != null && itemIds.length > 0 && rows.length !== itemIds.length) {
      throw new BadRequestException('Some cart items are invalid');
    }
    if (rows.length === 0) {
      throw new BadRequestException('Checkout items list is empty');
    }

    // Resolve promotion (active + within date range + usage limit)
    const promoRow = promotionCode
      ? await this.prisma.promotion.findUnique({ where: { code: promotionCode } })
      : null;
    let promotion: typeof promoRow = promoRow;
    if (promotion) {
      const now = new Date();
      if (promotion.discountBearer == null) promotion = null;
      else if (promotion.status !== 'ACTIVE') promotion = null;
      else if (promotion.startAt && promotion.startAt > now) promotion = null;
      else if (promotion.endAt && promotion.endAt < now) promotion = null;
      else if (promotion.usageLimit != null && promotion.usageCount >= promotion.usageLimit) promotion = null;
    }

    let productAmount = new Prisma.Decimal(0);
    let totalSellerDiscount = new Prisma.Decimal(0);
    let totalAdminDiscount = new Prisma.Decimal(0);
    let totalShippingFee = new Prisma.Decimal(0);
    let totalShippingDiscount = new Prisma.Decimal(0);
    let totalCustomerPaid = new Prisma.Decimal(0);
    let distanceKm: number | null = null;
    let freeship = false;

    // Determine freeship from promotion
    if (promotion?.isFreeship) freeship = true;

    // Group by shop
    const shopMap = new Map<string, {
      shopId: string; shopName: string;
      subtotal: Prisma.Decimal; itemIds: string[];
      sellerDiscount: Prisma.Decimal; shippingFee: number;
      shippingDiscount: number; customerPaid: number;
      latitude: number | null; longitude: number | null;
    }>();

    const now = new Date();
    const items = rows.map((row) => {
      const { product } = row;
      if (product.status !== 'ACTIVE') {
        throw new ConflictException(`Product "${product.name}" is not available`);
      }
      if (product.shop.status !== 'ACTIVE') {
        throw new ConflictException(`Shop "${product.shop.name}" is not active`);
      }
      const available = availableQuantity(product.inventory);
      if (row.quantity > available) {
        throw new ConflictException(
          `Only ${available} unit(s) available for "${product.name}"`,
        );
      }
      const pricing = calculateProductPricing(product, now);
      const lineTotal = pricing.finalPrice.mul(row.quantity);
      productAmount = productAmount.add(lineTotal);

      // Per-shop subtotal
      let entry = shopMap.get(product.shop.id);
      if (entry == null) {
        entry = {
          shopId: product.shop.id,
          shopName: product.shop.name,
          subtotal: new Prisma.Decimal(0),
          itemIds: [],
          sellerDiscount: new Prisma.Decimal(0),
          shippingFee: 0,
          shippingDiscount: 0,
          customerPaid: 0,
          latitude: product.shop.latitude ?? null,
          longitude: product.shop.longitude ?? null,
        };
        shopMap.set(product.shop.id, entry);
      }
      entry.subtotal = entry.subtotal.add(lineTotal);
      entry.itemIds.push(row.id);

      // Per-item promotion discount (if applicable)
      if (promotion) {
        const applicable =
          promotion.scope === 'ALL' ||
          (promotion.scope === 'SHOP' && promotion.shopId === product.shop.id);
        if (applicable) {
          let discount = new Prisma.Decimal(0);
          if (promotion.discountType === 'PERCENT') {
            discount = lineTotal.mul(promotion.discountValue).div(100);
            if (promotion.maxDiscount && discount.gt(promotion.maxDiscount)) {
              discount = promotion.maxDiscount;
            }
          } else {
            // AMOUNT discount spread proportionally if multi-item
            discount = promotion.discountValue.mul(new Prisma.Decimal(row.quantity)).div(
              new Prisma.Decimal(rows.reduce((s, r2) => s + r2.quantity, 0)),
            );
            if (promotion.maxDiscount && discount.gt(promotion.maxDiscount)) {
              discount = promotion.maxDiscount;
            }
          }
          if (discount.gt(lineTotal)) discount = lineTotal;
          if (discount.gt(0)) {
            if (promotion.discountBearer === 'SELLER') {
              entry.sellerDiscount = entry.sellerDiscount.add(discount);
              totalSellerDiscount = totalSellerDiscount.add(discount);
            } else {
              totalAdminDiscount = totalAdminDiscount.add(discount);
            }
          }
        }
      }

      return {
        cartItemId: row.id,
        productId: product.id,
        quantity: row.quantity,
        unitPrice: serializeDecimal(pricing.finalPrice),
        lineTotal: serializeDecimal(lineTotal),
        product: {
          id: product.id,
          name: product.name,
          slug: product.slug,
          image: product.images[0]?.imageUrl ?? null,
        },
        shop: { id: product.shop.id, name: product.shop.name, slug: product.shop.slug },
      };
    });

    // Shipping per shop (using first shop's coordinates as order delivery destination)
    const shopEntries = [...shopMap.values()];
    if (shopEntries.length > 0) {
      distanceKm = shopEntries[0].latitude != null && shopEntries[0].longitude != null
        ? null // Placeholder — actual lat/lng from user address will be added later
        : null;
    }
    // For simplicity in Phase 7: shipping is per-checkout, not per-shop distance.
    // The ShippingService.calcFee uses distance if available; otherwise base fee.
    // We will calculate shipping per shop based on the items in that shop.
    for (const entry of shopEntries) {
      const ship = this.shipping.calc(distanceKm, freeship);
      entry.shippingFee = ship.shippingFee;
      entry.shippingDiscount = ship.shippingDiscountAmount;
      entry.customerPaid = entry.subtotal.minus(entry.sellerDiscount).toNumber() + ship.shippingFee - ship.shippingDiscountAmount;
      totalShippingFee = totalShippingFee.add(new Prisma.Decimal(ship.shippingFee));
      totalShippingDiscount = totalShippingDiscount.add(new Prisma.Decimal(ship.shippingDiscountAmount));
      totalCustomerPaid = totalCustomerPaid.add(
        entry.subtotal.minus(entry.sellerDiscount).plus(new Prisma.Decimal(ship.shippingFee - ship.shippingDiscountAmount)),
      );
    }

    const shops = shopEntries.map((s) => ({
      shopId: s.shopId,
      shopName: s.shopName,
      subtotal: serializeDecimal(s.subtotal),
      itemIds: s.itemIds,
      sellerDiscount: serializeDecimal(s.sellerDiscount),
      shippingFee: String(s.shippingFee),
      shippingDiscount: String(s.shippingDiscount),
      customerPaid: String(s.customerPaid),
    }));

    return {
      items,
      shops,
      subtotal: serializeDecimal(productAmount),
      productAmount: serializeDecimal(productAmount),
      sellerDiscountAmount: serializeDecimal(totalSellerDiscount),
      adminDiscountAmount: serializeDecimal(totalAdminDiscount),
      shippingFee: serializeDecimal(totalShippingFee),
      shippingDiscountAmount: serializeDecimal(totalShippingDiscount),
      customerPaidAmount: serializeDecimal(totalCustomerPaid),
      distanceKm,
      freeship,
      discountBearer: promotion?.discountBearer ?? null,
      promotionCode: promotion?.code ?? null,
      total: serializeDecimal(totalCustomerPaid),
      itemCount: items.reduce((n, i) => n + i.quantity, 0),
      paymentMethod: 'VNPAY',
      shippingAddress,
    };
  }
}
