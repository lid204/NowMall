import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Product, Prisma as PrismaTypes } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { normalizedContainsPattern, normalizedSqlText } from '../common/search-normalization.js';
import { parsePrice } from '../common/serializers.js';
import { uniqueSlug } from '../common/slug.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ShopsService } from '../shops/shops.service.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { CreateProductImageDto } from './dto/create-image.dto.js';
import type { ProductQueryDto } from './dto/product-query.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';
import { serializeProductWithPricing } from './product-pricing.js';

function serialize<T extends Product>(product: T, now: Date = new Date()) {
  return serializeProductWithPricing(product, now);
}

type ProductIdRow = { id: string };

function productSearchSql(search: string | null | undefined): PrismaTypes.Sql | null {
  const pattern = normalizedContainsPattern(search);
  if (pattern == null) return null;

  return Prisma.sql`
    SELECT id
    FROM products
    WHERE ${normalizedSqlText(Prisma.sql`name`)} LIKE ${pattern} ESCAPE '\\\\'
  `;
}

function applyProductSearchIds(where: PrismaTypes.ProductWhereInput, matchingIds: string[] | null): void {
  if (matchingIds != null) where.id = { in: matchingIds };
}

function productOrderBy(sort: ProductQueryDto['sort']): PrismaTypes.ProductOrderByWithRelationInput[] {
  switch (sort) {
    case 'price_asc':
      return [{ price: 'asc' }, { id: 'asc' }];
    case 'price_desc':
      return [{ price: 'desc' }, { id: 'asc' }];
    case 'name':
      return [{ name: 'asc' }, { id: 'asc' }];
    case 'newest':
    default:
      return [{ createdAt: 'desc' }, { id: 'asc' }];
  }
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shopsService: ShopsService,
  ) {}

  private async matchingProductIds(search: string | null | undefined): Promise<string[] | null> {
    const sql = productSearchSql(search);
    if (sql == null) return null;

    const rows = await this.prisma.$queryRaw<ProductIdRow[]>(sql);
    return rows.map(({ id }) => id);
  }

  // ----- Ownership (single choke point) -----

  async requireOwnedProduct(sellerId: string, productId: string) {
    const shop = await this.shopsService.requireShopByOwnerId(sellerId);
    const product = await this.prisma.product.findFirst({
      where: { id: productId, shopId: shop.id },
    });
    if (product == null) {
      throw new ForbiddenException('Not your product');
    }
    return { shop, product };
  }

  // ----- Public catalog -----

  async listPublic(query: ProductQueryDto) {
    if (query.minPrice != null && query.maxPrice != null && query.minPrice > query.maxPrice) {
      throw new BadRequestException('minPrice must not exceed maxPrice');
    }
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const now = new Date();
    const orderBy = query.discountedOnly
      ? [{ discountPercent: 'desc' as const }, ...productOrderBy(query.sort)]
      : productOrderBy(query.sort);

    const where: PrismaTypes.ProductWhereInput = {
      status: 'ACTIVE',
      shop: { status: 'ACTIVE' },
      category: { status: 'ACTIVE' },
    };
    applyProductSearchIds(where, await this.matchingProductIds(query.search));
    if (query.categoryId != null) {
      where.categoryId = query.categoryId;
    }
    if (query.shopId != null) {
      where.shopId = query.shopId;
    }
    if (query.discountedOnly === true) {
      where.discountPercent = { gt: 0 };
      where.OR = [{ discountEndsAt: null }, { discountEndsAt: { gt: now } }];
    }
    if (query.minPrice != null || query.maxPrice != null) {
      where.price = {
        ...(query.minPrice != null ? { gte: new Prisma.Decimal(query.minPrice) } : {}),
        ...(query.maxPrice != null ? { lte: new Prisma.Decimal(query.maxPrice) } : {}),
      };
    }

    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        include: { images: { orderBy: { sortOrder: 'asc' } }, inventory: true },
      }),
    ]);
    return {
      data: rows.map((r) => serialize(r, now)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findPublicById(id: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        id,
        status: 'ACTIVE',
        shop: { status: 'ACTIVE' },
        category: { status: 'ACTIVE' },
      },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        inventory: true,
        shop: { select: { id: true, name: true, slug: true } },
        category: { select: { id: true, name: true, slug: true } },
      },
    });
    if (product == null) {
      throw new NotFoundException('Product not found');
    }
    return serialize(product);
  }

  async listByShopPublic(shopId: string, query: ProductQueryDto) {
    const shop = await this.prisma.shop.findFirst({
      where: { id: shopId, status: 'ACTIVE' },
    });
    if (shop == null) {
      throw new NotFoundException('Shop not found');
    }
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: PrismaTypes.ProductWhereInput = {
      shopId,
      status: 'ACTIVE',
      category: { status: 'ACTIVE' },
    };
    applyProductSearchIds(where, await this.matchingProductIds(query.search));
    if (query.categoryId != null) where.categoryId = query.categoryId;
    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        orderBy: productOrderBy(query.sort),
        skip: (page - 1) * limit,
        take: limit,
        include: { images: { orderBy: { sortOrder: 'asc' } }, inventory: true },
      }),
    ]);
    return {
      data: rows.map((r) => serialize(r)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ----- Seller (own shop) -----

  async listMine(sellerId: string, query: ProductQueryDto) {
    const shop = await this.shopsService.requireShopByOwnerId(sellerId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const where: PrismaTypes.ProductWhereInput = { shopId: shop.id };
    applyProductSearchIds(where, await this.matchingProductIds(query.search));
    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        orderBy: productOrderBy(query.sort),
        skip: (page - 1) * limit,
        take: limit,
        include: {
          images: { orderBy: { sortOrder: 'asc' } },
          inventory: true,
          category: true,
        },
      }),
    ]);
    return {
      data: rows.map((r) => serialize(r)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
  async createPractice(dto: any) {
    const category = await this.prisma.category.findFirst();
    if (!category) throw new Error('Chưa có danh mục trong DB');

    return this.prisma.product.create({
      data: {
        shopId: dto.shopId,
        categoryId: dto.categoryId || category.id,
        name: dto.name,
        slug: dto.name.toLowerCase().replace(/\s+/g, '-') + '-' + Date.now(),
        price: Number(dto.price),
      },
    });
  }
  async updatePractice(id: string, dto: any) {
    return this.prisma.product.update({
      where: { id },
      data: {
        name: dto.name,
        price: Number(dto.price),
      },
    });
  }
  async removePractice(id: string) {
    return this.prisma.product.delete({
      where: { id },
    });
  }
  async create(sellerId: string, dto: CreateProductDto) {
    const shop = await this.shopsService.requireShopByOwnerId(sellerId);
    const category = await this.prisma.category.findFirst({
      where: { id: dto.categoryId, status: 'ACTIVE' },
    });
    if (category == null) {
      throw new BadRequestException('Category not found or inactive');
    }
    const priceDecimal = parsePrice(dto.price);
    const slug = await uniqueSlug(dto.name, async (candidate) => {
      const found = await this.prisma.product.findUnique({
        where: { slug: candidate },
      });
      return found != null;
    });
    const quantity = dto.quantity ?? 0;
    const product = await this.prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          shopId: shop.id,
          categoryId: dto.categoryId,
          name: dto.name.trim(),
          slug,
          description: dto.description?.trim() || null,
          price: priceDecimal,
          status: 'DRAFT',
        },
        include: { images: true, inventory: true },
      });
      await tx.inventory.create({ data: { productId: created.id, quantity } });
      if (dto.images != null && dto.images.length > 0) {
        for (let i = 0; i < dto.images.length; i += 1) {
          await tx.productImage.create({
            data: {
              productId: created.id,
              imageUrl: dto.images[i]!.trim(),
              sortOrder: i,
              isPrimary: i === 0,
            },
          });
        }
      }
      return tx.product.findUniqueOrThrow({
        where: { id: created.id },
        include: { images: { orderBy: { sortOrder: 'asc' } }, inventory: true },
      });
    });
    return serialize(product!);
  }

  async getMineById(sellerId: string, productId: string) {
    const { product } = await this.requireOwnedProduct(sellerId, productId);
    const full = await this.prisma.product.findUnique({
      where: { id: product.id },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        inventory: true,
        category: true,
        shop: true,
      },
    });
    return serialize(full!);
  }

  async update(sellerId: string, productId: string, dto: UpdateProductDto) {
    await this.requireOwnedProduct(sellerId, productId);
    if (dto.categoryId != null) {
      const category = await this.prisma.category.findFirst({
        where: { id: dto.categoryId, status: 'ACTIVE' },
      });
      if (category == null) {
        throw new BadRequestException('Category not found or inactive');
      }
    }
    let priceDecimal: Prisma.Decimal | undefined;
    if (dto.price != null) {
      priceDecimal = parsePrice(dto.price);
    }
    const data: Prisma.ProductUpdateInput = {
      ...(dto.name != null ? { name: dto.name.trim() } : {}),
      ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
      ...(priceDecimal != null ? { price: priceDecimal } : {}),
      ...(dto.categoryId != null ? { category: { connect: { id: dto.categoryId } } } : {}),
    };
    // If name changed, need to check slug uniqueness — keep slug stable (do not auto-rename) unless duplicate.
    const updated = await this.prisma.product.update({
      where: { id: productId },
      data,
      include: { images: { orderBy: { sortOrder: 'asc' } }, inventory: true },
    });
    return serialize(updated);
  }

  async updateStatus(sellerId: string, productId: string, status: Product['status']) {
    await this.requireOwnedProduct(sellerId, productId);
    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: { status },
      include: { images: { orderBy: { sortOrder: 'asc' } }, inventory: true },
    });
    return serialize(updated);
  }

  async remove(sellerId: string, productId: string, hard?: boolean) {
    await this.requireOwnedProduct(sellerId, productId);
    if (hard === true) {
      await this.prisma.product.delete({ where: { id: productId } });
      return { id: productId, deleted: true };
    }
    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: { status: 'INACTIVE' },
      include: { images: true, inventory: true },
    });
    return serialize(updated);
  }

  // ----- Images (seller own) -----

  async addImage(sellerId: string, productId: string, dto: CreateProductImageDto) {
    await this.requireOwnedProduct(sellerId, productId);
    const existingCount = await this.prisma.productImage.count({
      where: { productId },
    });
    return this.prisma.productImage.create({
      data: {
        productId,
        imageUrl: dto.imageUrl.trim(),
        sortOrder: dto.sortOrder ?? existingCount,
        isPrimary: existingCount === 0,
      },
    });
  }

  async updateImage(
    sellerId: string,
    productId: string,
    imageId: string,
    dto: { imageUrl?: string; sortOrder?: number },
  ) {
    await this.requireOwnedProduct(sellerId, productId);
    const image = await this.prisma.productImage.findUnique({
      where: { id: imageId },
    });
    if (image == null || image.productId !== productId) {
      throw new NotFoundException('Image not found');
    }
    return this.prisma.productImage.update({
      where: { id: imageId },
      data: {
        ...(dto.imageUrl != null ? { imageUrl: dto.imageUrl.trim() } : {}),
        ...(dto.sortOrder != null ? { sortOrder: dto.sortOrder } : {}),
      },
    });
  }

  async deleteImage(sellerId: string, productId: string, imageId: string) {
    await this.requireOwnedProduct(sellerId, productId);
    const image = await this.prisma.productImage.findUnique({
      where: { id: imageId },
    });
    if (image == null || image.productId !== productId) {
      throw new NotFoundException('Image not found');
    }
    await this.prisma.productImage.delete({ where: { id: imageId } });
    return { id: imageId, deleted: true };
  }

  // ----- Inventory (seller own) -----

  async getInventory(sellerId: string, productId: string) {
    await this.requireOwnedProduct(sellerId, productId);
    const inventory = await this.prisma.inventory.findUnique({
      where: { productId },
    });
    if (inventory == null) {
      throw new NotFoundException('Inventory not found');
    }
    return inventory;
  }

  async updateInventory(sellerId: string, productId: string, quantity: number) {
    await this.requireOwnedProduct(sellerId, productId);
    const existing = await this.prisma.inventory.findUnique({
      where: { productId },
    });
    if (existing == null) {
      throw new NotFoundException('Inventory not found');
    }
    if (quantity < 0) {
      throw new BadRequestException('Quantity must be >= 0');
    }
    if (quantity < existing.reservedQuantity) {
      throw new BadRequestException('Quantity must not be less than reservedQuantity');
    }
    return this.prisma.inventory.update({
      where: { productId },
      data: { quantity },
    });
  }

  // ----- Admin (no ownership) -----

  async adminList(query: ProductQueryDto & { status?: Product['status'] }) {
    if (query.minPrice != null && query.maxPrice != null && query.minPrice > query.maxPrice) {
      throw new BadRequestException('minPrice must not exceed maxPrice');
    }
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: PrismaTypes.ProductWhereInput = {};
    if (query.status != null) where.status = query.status;
    applyProductSearchIds(where, await this.matchingProductIds(query.search));
    if (query.categoryId != null) where.categoryId = query.categoryId;
    if (query.shopId != null) where.shopId = query.shopId;
    if (query.minPrice != null || query.maxPrice != null) {
      where.price = {
        ...(query.minPrice != null ? { gte: new Prisma.Decimal(query.minPrice) } : {}),
        ...(query.maxPrice != null ? { lte: new Prisma.Decimal(query.maxPrice) } : {}),
      };
    }
    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        orderBy: productOrderBy(query.sort),
        skip: (page - 1) * limit,
        take: limit,
        include: {
          images: { orderBy: { sortOrder: 'asc' } },
          inventory: true,
          shop: true,
          category: true,
        },
      }),
    ]);
    return {
      data: rows.map((r) => serialize(r)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async adminFindById(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        inventory: true,
        shop: true,
        category: true,
      },
    });
    if (product == null) {
      throw new NotFoundException('Product not found');
    }
    return serialize(product);
  }

  async adminUpdateStatus(id: string, status: Product['status']) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (product == null) {
      throw new NotFoundException('Product not found');
    }
    const updated = await this.prisma.product.update({
      where: { id },
      data: { status },
      include: { images: true, inventory: true },
    });
    return serialize(updated);
  }

  async adminGetInventory(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (product == null) {
      throw new NotFoundException('Product not found');
    }
    const inventory = await this.prisma.inventory.findUnique({
      where: { productId },
    });
    if (inventory == null) {
      throw new NotFoundException('Inventory not found');
    }
    return inventory;
  }

  async adminUpdateInventory(productId: string, quantity: number) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (product == null) {
      throw new NotFoundException('Product not found');
    }
    const existing = await this.prisma.inventory.findUnique({
      where: { productId },
    });
    if (existing == null) {
      throw new NotFoundException('Inventory not found');
    }
    if (quantity < existing.reservedQuantity) {
      throw new BadRequestException('Quantity must not be less than reservedQuantity');
    }
    return this.prisma.inventory.update({
      where: { productId },
      data: { quantity },
    });
  }

  async adminListInventory() {
    const rows = await this.prisma.inventory.findMany({
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            shop: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return rows;
  }
}
