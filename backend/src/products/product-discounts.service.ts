import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma as PrismaTypes } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ProductPricingPublisher,
  type ProductPricingUpdatedEvent,
} from '../realtime/product-pricing-publisher.js';
import { ShopsService } from '../shops/shops.service.js';
import type { ProductDiscountDto } from './dto/product-discount.dto.js';
import { serializeProductWithPricing } from './product-pricing.js';

const fullProductInclude = {
  images: { orderBy: { sortOrder: 'asc' as const } },
  inventory: true,
  shop: true,
  category: true,
};

@Injectable()
export class ProductDiscountsService {
  private readonly logger = new Logger(ProductDiscountsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly shopsService: ShopsService,
    private readonly pricingPublisher: ProductPricingPublisher,
  ) {}

  private discountData(dto: ProductDiscountDto): PrismaTypes.ProductUpdateManyMutationInput {
    if (dto.discountPercent === 0) {
      return { discountPercent: 0, discountEndsAt: null };
    }
    return {
      discountPercent: dto.discountPercent,
      discountEndsAt: dto.discountEndsAt == null ? null : new Date(dto.discountEndsAt),
    };
  }

  private async publishForProducts(where: PrismaTypes.ProductWhereInput, now: Date): Promise<void> {
    let rows: Array<{
      livestreamId: string;
      product: {
        id: string;
        price: PrismaTypes.Decimal;
        discountPercent: number;
        discountEndsAt: Date | null;
      };
    }>;
    try {
      rows = await this.prisma.livestreamProduct.findMany({
        where: {
          livestream: { status: 'LIVE' },
          product: where,
        },
        select: {
          livestreamId: true,
          product: {
            select: {
              id: true,
              price: true,
              discountPercent: true,
              discountEndsAt: true,
            },
          },
        },
      });
    } catch (error) {
      // The durable mutation has already committed. Realtime lookup/emit is
      // best-effort and must never turn a successful update into an API error.
      this.logger.warn(
        `Product pricing realtime lookup failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return;
    }

    const byRoom = new Map<
      string,
      Array<{
        productId: string;
        price: string;
        discountPercent: number;
        discountEndsAt: string | null;
        finalPrice: string;
      }>
    >();
    for (const row of rows) {
      const product = serializeProductWithPricing(row.product, now);
      const updates = byRoom.get(row.livestreamId) ?? [];
      updates.push({
        productId: row.product.id,
        price: product.price,
        discountPercent: product.discountPercent,
        discountEndsAt: product.discountEndsAt,
        finalPrice: product.finalPrice,
      });
      byRoom.set(row.livestreamId, updates);
    }
    const events: ProductPricingUpdatedEvent[] = [];
    const chunkSize = 100;
    for (const [livestreamId, products] of byRoom) {
      for (let i = 0; i < products.length; i += chunkSize) {
        events.push({ livestreamId, products: products.slice(i, i + chunkSize) });
      }
    }
    this.pricingPublisher.publish(events);
  }

  async sellerUpdate(sellerId: string, productId: string, dto: ProductDiscountDto) {
    const shop = await this.shopsService.requireShopByOwnerId(sellerId);
    const product = await this.prisma.product.findFirst({ where: { id: productId, shopId: shop.id } });
    if (product == null) throw new ForbiddenException('Not your product');

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: this.discountData(dto),
      include: fullProductInclude,
    });
    const now = new Date();
    await this.publishForProducts({ id: productId }, now);
    return serializeProductWithPricing(updated, now);
  }

  sellerClear(sellerId: string, productId: string) {
    return this.sellerUpdate(sellerId, productId, { discountPercent: 0, discountEndsAt: null });
  }

  async sellerBulkUpdate(sellerId: string, dto: ProductDiscountDto) {
    const shop = await this.shopsService.requireShopByOwnerId(sellerId);
    const result = await this.prisma.product.updateMany({
      where: { shopId: shop.id },
      data: this.discountData(dto),
    });
    const now = new Date();
    await this.publishForProducts({ shopId: shop.id }, now);
    return { count: result.count };
  }

  sellerBulkClear(sellerId: string) {
    return this.sellerBulkUpdate(sellerId, { discountPercent: 0, discountEndsAt: null });
  }

  async adminUpdate(productId: string, dto: ProductDiscountDto) {
    const exists = await this.prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (exists == null) throw new NotFoundException('Product not found');

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: this.discountData(dto),
      include: fullProductInclude,
    });
    const now = new Date();
    await this.publishForProducts({ id: productId }, now);
    return serializeProductWithPricing(updated, now);
  }

  adminClear(productId: string) {
    return this.adminUpdate(productId, { discountPercent: 0, discountEndsAt: null });
  }

  async adminBulkUpdate(dto: ProductDiscountDto) {
    const result = await this.prisma.product.updateMany({ data: this.discountData(dto) });
    const now = new Date();
    await this.publishForProducts({}, now);
    return { count: result.count };
  }

  adminBulkClear() {
    return this.adminBulkUpdate({ discountPercent: 0, discountEndsAt: null });
  }
}
