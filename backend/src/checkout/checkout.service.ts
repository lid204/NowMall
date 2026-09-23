import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { availableQuantity, serializeDecimal } from '../common/serializers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CartService } from '../cart/cart.service.js';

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
  }[];
  subtotal: string;
  total: string;
  itemCount: number;
  paymentMethod: 'VNPAY';
};

/**
 * Checkout preparation — validates cart items against DB, recalculates all prices.
 * Never accepts price/total from the client. Does NOT create Order (Phase 5).
 * Does NOT reserve/decrement inventory.
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cartService: CartService,
  ) {}

  async prepare(userId: string, itemIds?: CheckoutItemIds): Promise<CheckoutSummary> {
    const cart = await this.cartService.ensureCart(userId);

    const where: Prisma.CartItemWhereInput =
      itemIds != null && itemIds.length > 0
        ? { cartId: cart.id, id: { in: itemIds } }
        : { cartId: cart.id };

    const rows = await this.prisma.cartItem.findMany({
      where,
      include: {
        product: {
          include: {
            shop: { select: { id: true, name: true, slug: true, status: true } },
            images: { orderBy: { sortOrder: 'asc' }, take: 1 },
            inventory: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // If client specified itemIds, they must all belong to this cart (404 otherwise).
    if (itemIds != null && itemIds.length > 0 && rows.length !== itemIds.length) {
      throw new BadRequestException('Some cart items are invalid');
    }
    if (rows.length === 0) {
      throw new BadRequestException('Checkout items list is empty');
    }

    let subtotal = new Prisma.Decimal(0);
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
      const lineTotal = product.price.mul(row.quantity);
      subtotal = subtotal.add(lineTotal);
      return {
        cartItemId: row.id,
        productId: product.id,
        quantity: row.quantity,
        unitPrice: serializeDecimal(product.price),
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

    // Group by shop for multi-shop carts (Phase 5 will split into one Order per shop).
    const shopMap = new Map<
      string,
      { shopId: string; shopName: string; subtotal: Prisma.Decimal; itemIds: string[] }
    >();
    for (const item of items) {
      let entry = shopMap.get(item.shop.id);
      if (entry == null) {
        entry = {
          shopId: item.shop.id,
          shopName: item.shop.name,
          subtotal: new Prisma.Decimal(0),
          itemIds: [],
        };
        shopMap.set(item.shop.id, entry);
      }
      entry.subtotal = entry.subtotal.add(new Prisma.Decimal(item.lineTotal));
      entry.itemIds.push(item.cartItemId);
    }

    const shops = [...shopMap.values()].map((s) => ({
      shopId: s.shopId,
      shopName: s.shopName,
      subtotal: serializeDecimal(s.subtotal),
      itemIds: s.itemIds,
    }));

    return {
      items,
      shops,
      subtotal: serializeDecimal(subtotal),
      total: serializeDecimal(subtotal),
      itemCount: items.reduce((n, i) => n + i.quantity, 0),
      paymentMethod: 'VNPAY',
    };
  }
}
