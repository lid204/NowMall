import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Cart, CartItem, Product } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { availableQuantity, serializeDecimal } from '../common/serializers.js';
import { calculateProductPricing } from '../products/product-pricing.js';
import { PrismaService } from '../prisma/prisma.service.js';

type CartItemWithProduct = CartItem & {
  product: Product & {
    shop: { id: string; name: string; slug: string; status: string };
    images: { id: string; imageUrl: string; sortOrder: number; isPrimary: boolean }[];
    inventory: { quantity: number; reservedQuantity: number } | null;
  };
};

type CartJson = {
  id: string;
  userId: string;
  items: {
    id: string;
    productId: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    available: number;
    product: {
      id: string;
      name: string;
      slug: string;
      status: string;
      price: string;
      discountPercent: number;
      discountEndsAt: string | null;
      finalPrice: string;
      shop: { id: string; name: string; slug: string };
      image: string | null;
    };
  }[];
  subtotal: string;
  total: string;
  itemCount: number;
};

function requireSaleable(item: CartItemWithProduct): void {
  if (item.product.status !== 'ACTIVE') {
    throw new ConflictException(`Product "${item.product.name}" is no longer available`);
  }
  if (item.product.shop.status !== 'ACTIVE') {
    throw new ConflictException(`Shop "${item.product.shop.name}" is not active`);
  }
}

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  /** Get or lazily create the cart for a user (1 user = 1 cart). */
  async ensureCart(userId: string): Promise<Cart> {
    const existing = await this.prisma.cart.findUnique({ where: { userId } });
    if (existing != null) return existing;
    return this.prisma.cart.create({ data: { userId } });
  }

  async getCart(userId: string): Promise<CartJson> {
    const cart = await this.ensureCart(userId);
    return this.serializeCart(cart.id, userId);
  }

  async addItem(userId: string, productId: string, quantity: number): Promise<CartJson> {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new BadRequestException('quantity must be an integer >= 1');
    }
    const cart = await this.ensureCart(userId);

    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        shop: { select: { id: true, name: true, slug: true, status: true } },
        images: { orderBy: { sortOrder: 'asc' }, take: 1 },
        inventory: true,
      },
    });
    if (product == null) throw new NotFoundException('Product not found');
    if (product.status !== 'ACTIVE') {
      throw new ConflictException('Product is not available');
    }
    if (product.shop.status !== 'ACTIVE') {
      throw new ConflictException('Shop is not active');
    }

    const available = availableQuantity(product.inventory);
    const existing = await this.prisma.cartItem.findUnique({
      where: { cartId_productId: { cartId: cart.id, productId } },
    });
    const nextQty = (existing?.quantity ?? 0) + quantity;
    if (nextQty > available) {
      throw new ConflictException(
        `Only ${available} unit(s) available for "${product.name}"`,
      );
    }

    if (existing != null) {
      await this.prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: nextQty },
      });
    } else {
      await this.prisma.cartItem.create({
        data: { cartId: cart.id, productId, quantity },
      });
    }
    return this.serializeCart(cart.id, userId);
  }

  async updateItem(userId: string, itemId: string, quantity: number): Promise<CartJson> {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new BadRequestException('quantity must be an integer >= 1');
    }
    const cart = await this.ensureCart(userId);
    const item = await this.loadOwnedItem(cart.id, itemId);

    const available = availableQuantity(item.product.inventory);
    if (quantity > available) {
      throw new ConflictException(
        `Only ${available} unit(s) available for "${item.product.name}"`,
      );
    }
    await this.prisma.cartItem.update({ where: { id: itemId }, data: { quantity } });
    return this.serializeCart(cart.id, userId);
  }

  async removeItem(userId: string, itemId: string): Promise<CartJson> {
    const cart = await this.ensureCart(userId);
    const item = await this.loadOwnedItem(cart.id, itemId);
    await this.prisma.cartItem.delete({ where: { id: item.id } });
    return this.serializeCart(cart.id, userId);
  }

  async clear(userId: string): Promise<CartJson> {
    const cart = await this.ensureCart(userId);
    await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    return this.serializeCart(cart.id, userId);
  }

  // ----- internal helpers -----

  private async loadOwnedItem(cartId: string, itemId: string): Promise<CartItemWithProduct> {
    const item = await this.prisma.cartItem.findUnique({
      where: { id: itemId },
      include: {
        product: {
          include: {
            shop: { select: { id: true, name: true, slug: true, status: true } },
            images: { orderBy: { sortOrder: 'asc' }, take: 1 },
            inventory: true,
          },
        },
      },
    });
    // Cross-user: 404 (never leak existence of another user's item).
    if (item == null || item.cartId !== cartId) {
      throw new NotFoundException('Cart item not found');
    }
    requireSaleable(item);
    return item;
  }

  /** Recalculate totals from DB prices — never trust client totals. */
  private async serializeCart(cartId: string, userId: string): Promise<CartJson> {
    const cart = await this.prisma.cart.findUnique({
      where: { id: cartId },
      include: {
        items: {
          orderBy: { createdAt: 'asc' },
          include: {
            product: {
              include: {
                shop: { select: { id: true, name: true, slug: true, status: true } },
                images: { orderBy: { sortOrder: 'asc' }, take: 1 },
                inventory: true,
              },
            },
          },
        },
      },
    });
    if (cart == null) throw new NotFoundException('Cart not found');

    let subtotal = new Prisma.Decimal(0);
    const now = new Date();
    const items = cart.items.map((item) => {
      const pricing = calculateProductPricing(item.product, now);
      const line = pricing.finalPrice.mul(item.quantity);
      subtotal = subtotal.add(line);
      return {
        id: item.id,
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: serializeDecimal(pricing.finalPrice),
        lineTotal: serializeDecimal(line),
        available: availableQuantity(item.product.inventory),
        product: {
          id: item.product.id,
          name: item.product.name,
          slug: item.product.slug,
          status: item.product.status,
          price: serializeDecimal(pricing.originalPrice),
          discountPercent: pricing.discountPercent,
          discountEndsAt: pricing.discountEndsAt?.toISOString() ?? null,
          finalPrice: serializeDecimal(pricing.finalPrice),
          shop: {
            id: item.product.shop.id,
            name: item.product.shop.name,
            slug: item.product.shop.slug,
          },
          image: item.product.images[0]?.imageUrl ?? null,
        },
      };
    });

    return {
      id: cart.id,
      userId,
      items,
      subtotal: serializeDecimal(subtotal),
      total: serializeDecimal(subtotal), // no discounts/shipping in Phase 4
      itemCount: items.reduce((n, i) => n + i.quantity, 0),
    };
  }
}
