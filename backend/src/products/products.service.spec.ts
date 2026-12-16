import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductsService } from './products.service.js';
import type { CreateProductDto } from './dto/create-product.dto.js';

const SELLER_A = 'seller-a';
const SELLER_B = 'seller-b';
const SHOP_A = 'shop-a';
const PRODUCT_A = 'product-a';
const CATEGORY_ACTIVE = 'cat-active';

type Tx = {
  product: {
    create: ReturnType<typeof vi.fn>;
    findUniqueOrThrow: ReturnType<typeof vi.fn>;
  };
  inventory: { create: ReturnType<typeof vi.fn> };
  productImage: { create: ReturnType<typeof vi.fn> };
};

function makeTx(): Tx {
  return {
    product: { create: vi.fn(), findUniqueOrThrow: vi.fn() },
    inventory: { create: vi.fn() },
    productImage: { create: vi.fn() },
  };
}

type MockPrisma = {
  product: {
    findFirst: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  category: { findFirst: ReturnType<typeof vi.fn> };
  inventory: {
    findUnique: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  productImage: {
    findUnique: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
  };
  shop: { findFirst: ReturnType<typeof vi.fn> };
  $queryRaw: ReturnType<typeof vi.fn>;
  $transaction: ReturnType<typeof vi.fn>;
};

function makePrisma(): MockPrisma {
  return {
    product: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    category: { findFirst: vi.fn() },
    inventory: { findUnique: vi.fn(), update: vi.fn() },
    productImage: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    shop: { findFirst: vi.fn() },
    $queryRaw: vi.fn().mockResolvedValue([]),
    $transaction: vi.fn(),
  };
}

function makeShopsService(ownerIdBySeller: Record<string, { id: string } | null>) {
  return {
    requireShopByOwnerId: vi.fn(async (sellerId: string) => {
      const shop = ownerIdBySeller[sellerId];
      if (shop == null) throw new NotFoundException('Shop not found for seller');
      return shop;
    }),
  };
}

const productA = {
  id: PRODUCT_A,
  shopId: SHOP_A,
  categoryId: CATEGORY_ACTIVE,
  name: 'iPhone',
  slug: 'iphone',
  price: new Prisma.Decimal('1000.00'),
  status: 'ACTIVE' as const,
};

describe('ProductsService', () => {
  let prisma: MockPrisma;
  let shops: ReturnType<typeof makeShopsService>;
  let service: ProductsService;

  beforeEach(() => {
    prisma = makePrisma();
    shops = makeShopsService({
      [SELLER_A]: { id: SHOP_A },
      [SELLER_B]: { id: 'shop-b' },
    });
    service = new ProductsService(prisma as never, shops as never);
    vi.clearAllMocks();
  });

  describe('ownership', () => {
    it("seller B cannot touch seller A's product (403)", async () => {
      // product A belongs to shop A; seller B resolves to shop-b
      prisma.product.findFirst.mockResolvedValue(null);
      await expect(service.requireOwnedProduct(SELLER_B, PRODUCT_A)).rejects.toThrow(ForbiddenException);
      expect(prisma.product.findFirst).toHaveBeenCalledWith({
        where: { id: PRODUCT_A, shopId: 'shop-b' },
      });
    });

    it('inventory update by non-owner is denied', async () => {
      prisma.product.findFirst.mockResolvedValue(null);
      await expect(service.updateInventory(SELLER_B, PRODUCT_A, 10)).rejects.toThrow(ForbiddenException);
    });

    it('image add by non-owner is denied', async () => {
      prisma.product.findFirst.mockResolvedValue(null);
      await expect(
        service.addImage(SELLER_B, PRODUCT_A, {
          imageUrl: 'https://x.test/a.jpg',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('create', () => {
    const dto: CreateProductDto = {
      name: 'Sản phẩm mới',
      price: '199000',
      categoryId: CATEGORY_ACTIVE,
      quantity: 10,
    };

    it('creates product + inventory in transaction with Decimal price', async () => {
      prisma.category.findFirst.mockResolvedValue({
        id: CATEGORY_ACTIVE,
        status: 'ACTIVE',
      });
      prisma.product.findUnique.mockResolvedValue(null); // slug free
      const tx = makeTx();
      tx.product.create.mockResolvedValue({
        ...productA,
        id: 'p-new',
        price: new Prisma.Decimal('199000'),
      });
      tx.product.findUniqueOrThrow.mockResolvedValue({
        ...productA,
        id: 'p-new',
        price: new Prisma.Decimal('199000'),
        images: [],
        inventory: { quantity: 10 },
      });
      prisma.$transaction.mockImplementation(async (fn: (t: Tx) => unknown) => fn(tx));

      const result = await service.create(SELLER_A, dto);
      expect(result.price).toBe('199000.00');
      expect(tx.inventory.create).toHaveBeenCalledWith({
        data: { productId: 'p-new', quantity: 10 },
      });
      expect(tx.product.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            price: expect.any(Prisma.Decimal),
            status: 'DRAFT',
          }),
        }),
      );
    });

    it('rejects price <= 0 (400)', async () => {
      prisma.category.findFirst.mockResolvedValue({
        id: CATEGORY_ACTIVE,
        status: 'ACTIVE',
      });
      await expect(service.create(SELLER_A, { ...dto, price: '0' })).rejects.toThrow(BadRequestException);
      await expect(service.create(SELLER_A, { ...dto, price: '-5' })).rejects.toThrow(BadRequestException);
    });

    it('rejects missing/inactive category (400)', async () => {
      prisma.category.findFirst.mockResolvedValue(null);
      await expect(service.create(SELLER_A, dto)).rejects.toThrow(BadRequestException);
    });
  });

  describe('public catalog', () => {
    it('builds ACTIVE-only where with filters and pagination meta', async () => {
      prisma.product.count.mockResolvedValue(1);
      prisma.$queryRaw.mockResolvedValue([{ id: PRODUCT_A }]);
      prisma.product.findMany.mockResolvedValue([
        {
          ...productA,
          images: [],
          inventory: { quantity: 5, reservedQuantity: 0 },
        },
      ]);
      const res = await service.listPublic({
        search: 'iphone',
        categoryId: CATEGORY_ACTIVE,
        minPrice: 100,
        maxPrice: 5000,
        sort: 'price_asc',
        page: 1,
        limit: 20,
      });
      expect(res.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
      expect(res.data[0]!.price).toBe('1000.00');
      const callArg = prisma.product.findMany.mock.calls[0]![0] as {
        where: Record<string, unknown>;
        orderBy: Record<string, string>;
      };
      expect(callArg.where.status).toBe('ACTIVE');
      expect(callArg.where.id).toEqual({ in: [PRODUCT_A] });
      expect(callArg.where.shop).toEqual({ status: 'ACTIVE' });
      expect(callArg.where.category).toEqual({ status: 'ACTIVE' });
      expect(callArg.orderBy).toEqual([{ price: 'asc' }, { id: 'asc' }]);
    });

    it('filters and prioritizes only currently active discounts', async () => {
      prisma.product.count.mockResolvedValue(0);
      prisma.product.findMany.mockResolvedValue([]);

      await service.listPublic({ discountedOnly: true, sort: 'newest' });

      const callArg = prisma.product.findMany.mock.calls[0]![0] as {
        where: Record<string, unknown>;
        orderBy: Array<Record<string, string>>;
      };
      expect(callArg.where.discountPercent).toEqual({ gt: 0 });
      expect(callArg.where.OR).toEqual([
        { discountEndsAt: null },
        { discountEndsAt: { gt: expect.any(Date) } },
      ]);
      expect(callArg.orderBy).toEqual([
        { discountPercent: 'desc' },
        { createdAt: 'desc' },
        { id: 'asc' },
      ]);
    });

    it('normalizes whitespace/case and escapes LIKE wildcards before filtering', async () => {
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.product.count.mockResolvedValue(0);
      prisma.product.findMany.mockResolvedValue([]);

      await service.listPublic({ search: '  IPH One%_\\  ' });

      const sql = prisma.$queryRaw.mock.calls[0]![0] as {
        strings: string[];
        values: unknown[];
      };
      expect(sql.strings.join('?')).toContain('LOWER(REPLACE');
      expect(sql.strings.join('?')).toContain("UNHEX('C2A0')");
      expect(sql.strings.join('?')).toContain("UNHEX('E280AF')");
      expect(sql.strings.join('?')).toContain("ESCAPE '\\\\'");
      expect(sql.values).toEqual(['%iphone\\%\\_\\\\%']);
      expect(prisma.product.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: { in: [] } }),
        }),
      );
    });

    it('preserves filters and uses a stable id tie-breaker with smart search', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: PRODUCT_A }]);
      prisma.product.count.mockResolvedValue(0);
      prisma.product.findMany.mockResolvedValue([]);

      await service.listPublic({
        search: 'i phone',
        categoryId: CATEGORY_ACTIVE,
        shopId: SHOP_A,
        minPrice: 100,
        maxPrice: 5000,
        sort: 'name',
      });

      const callArg = prisma.product.findMany.mock.calls[0]![0] as {
        where: Record<string, unknown>;
        orderBy: Array<Record<string, string>>;
      };
      expect(callArg.where).toEqual(
        expect.objectContaining({
          id: { in: [PRODUCT_A] },
          categoryId: CATEGORY_ACTIVE,
          shopId: SHOP_A,
          price: {
            gte: expect.any(Prisma.Decimal),
            lte: expect.any(Prisma.Decimal),
          },
        }),
      );
      expect(callArg.orderBy).toEqual([{ name: 'asc' }, { id: 'asc' }]);
    });

    it('rejects minPrice > maxPrice (400)', async () => {
      await expect(service.listPublic({ minPrice: 100, maxPrice: 50 })).rejects.toThrow(BadRequestException);
    });

    it('public detail 404 when product not ACTIVE', async () => {
      prisma.product.findFirst.mockResolvedValue(null);
      await expect(service.findPublicById('draft-id')).rejects.toThrow(NotFoundException);
      expect(prisma.product.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: 'ACTIVE' }),
        }),
      );
    });
  });

  describe('seller CRUD + inventory', () => {
    it('update owned product succeeds', async () => {
      prisma.product.findFirst.mockResolvedValue(productA);
      prisma.category.findFirst.mockResolvedValue({
        id: CATEGORY_ACTIVE,
        status: 'ACTIVE',
      });
      prisma.product.update.mockResolvedValue({
        ...productA,
        name: 'New',
        images: [],
        inventory: null,
      });
      const res = await service.update(SELLER_A, PRODUCT_A, { name: 'New' });
      expect(res.name).toBe('New');
    });

    it('inventory quantity < 0 rejected by service (400)', async () => {
      prisma.product.findFirst.mockResolvedValue(productA);
      prisma.inventory.findUnique.mockResolvedValue({
        productId: PRODUCT_A,
        quantity: 5,
        reservedQuantity: 0,
      });
      await expect(service.updateInventory(SELLER_A, PRODUCT_A, -1)).rejects.toThrow(BadRequestException);
    });

    it('inventory quantity < reservedQuantity rejected (400)', async () => {
      prisma.product.findFirst.mockResolvedValue(productA);
      prisma.inventory.findUnique.mockResolvedValue({
        productId: PRODUCT_A,
        quantity: 10,
        reservedQuantity: 8,
      });
      await expect(service.updateInventory(SELLER_A, PRODUCT_A, 5)).rejects.toThrow(BadRequestException);
    });

    it('delete defaults to soft deactivate (INACTIVE)', async () => {
      prisma.product.findFirst.mockResolvedValue(productA);
      prisma.product.update.mockResolvedValue({
        ...productA,
        status: 'INACTIVE',
      });
      const res = await service.remove(SELLER_A, PRODUCT_A);
      expect(prisma.product.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'INACTIVE' } }));
      expect((res as { status: string }).status).toBe('INACTIVE');
    });

    it('404 when seller has no shop', async () => {
      await expect(service.listMine('no-shop-seller', {})).rejects.toThrow(NotFoundException);
    });
  });

  describe('admin', () => {
    it('admin list ignores ownership and can filter status', async () => {
      prisma.product.count.mockResolvedValue(0);
      prisma.product.findMany.mockResolvedValue([]);
      const res = await service.adminList({ status: 'DRAFT' });
      expect(res.data).toEqual([]);
      const callArg = prisma.product.findMany.mock.calls[0]![0] as {
        where: Record<string, unknown>;
      };
      expect(callArg.where.status).toBe('DRAFT');
    });

    it('admin list applies search, category, shop, price range and sort together', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: PRODUCT_A }]);
      prisma.product.count.mockResolvedValue(1);
      prisma.product.findMany.mockResolvedValue([]);

      await service.adminList({
        search: 'ip h',
        status: 'ACTIVE',
        categoryId: CATEGORY_ACTIVE,
        shopId: SHOP_A,
        minPrice: 100,
        maxPrice: 5000,
        sort: 'price_desc',
      });

      const callArg = prisma.product.findMany.mock.calls[0]![0] as {
        where: Record<string, unknown>;
        orderBy: unknown;
      };
      expect(callArg.where).toMatchObject({
        id: { in: [PRODUCT_A] },
        status: 'ACTIVE',
        categoryId: CATEGORY_ACTIVE,
        shopId: SHOP_A,
      });
      expect(callArg.orderBy).toEqual([{ price: 'desc' }, { id: 'asc' }]);
    });

    it('admin list rejects an inverted price range', async () => {
      await expect(
        service.adminList({ minPrice: 5000, maxPrice: 100 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('admin can update any product status', async () => {
      prisma.product.findUnique.mockResolvedValue(productA);
      prisma.product.update.mockResolvedValue({
        ...productA,
        status: 'ACTIVE',
        images: [],
        inventory: null,
      });
      const res = await service.adminUpdateStatus(PRODUCT_A, 'ACTIVE');
      expect(res.status).toBe('ACTIVE');
    });

    it('admin inventory update 404 for unknown product', async () => {
      prisma.product.findUnique.mockResolvedValue(null);
      await expect(service.adminUpdateInventory('missing', 10)).rejects.toThrow(NotFoundException);
    });
  });
});
