import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CartService } from './cart.service.js';

type Item = {
  id: string;
  cartId: string;
  productId: string;
  quantity: number;
  product: {
    id: string;
    name: string;
    slug: string;
    status: string;
    price: Prisma.Decimal;
    discountPercent?: number;
    discountEndsAt?: Date | null;
    shop: { id: string; name: string; slug: string; status: string };
    images: { id: string; imageUrl: string; sortOrder: number; isPrimary: boolean }[];
    inventory: { quantity: number; reservedQuantity: number } | null;
  };
};

function makeProduct(overrides: Partial<Item['product']> = {}): Item['product'] {
  return {
    id: 'p1',
    name: 'iPhone',
    slug: 'iphone',
    status: 'ACTIVE',
    price: new Prisma.Decimal('25990000'),
    shop: { id: 's1', name: 'Tech', slug: 'tech', status: 'ACTIVE' },
    images: [],
    inventory: { quantity: 50, reservedQuantity: 0 },
    ...overrides,
  };
}

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'ci1',
    cartId: 'cart1',
    productId: 'p1',
    quantity: 2,
    product: makeProduct(),
    ...overrides,
  };
}

function makePrisma() {
  return {
    cart: { findUnique: vi.fn(), create: vi.fn() },
    cartItem: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    product: { findUnique: vi.fn() },
  };
}

const CART_ROW = { id: 'cart1', userId: 'u1', createdAt: new Date(), updatedAt: new Date() };

/**
 * Wire cart.findUnique so that:
 *  - ensureCart (where.userId) finds CART_ROW
 *  - serializeCart (where.id + include.items) returns CART_ROW + items
 *  - cartItem.findMany is used by serializeCart for item rows
 */
function wireCart(prisma: ReturnType<typeof makePrisma>, items: Item[]): void {
  prisma.cart.findUnique.mockImplementation(async (args: {
    where: { id?: string; userId?: string };
    include?: unknown;
  }) => {
    if (args.include != null) {
      return { ...CART_ROW, items };
    }
    if (args.where.userId != null) return CART_ROW;
    if (args.where.id != null) return CART_ROW;
    return null;
  });
}

describe('CartService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: CartService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new CartService(prisma as never);
    vi.clearAllMocks();
  });

  it('returns cart with totals computed from DB prices', async () => {
    wireCart(prisma, [makeItem({ quantity: 2 })]);
    const result = await service.getCart('u1');
    expect(result.items[0].unitPrice).toBe('25990000.00');
    expect(result.items[0].lineTotal).toBe('51980000.00');
    expect(result.total).toBe('51980000.00');
    expect(result.itemCount).toBe(2);
  });

  it('uses effective discounted price for cart lines while preserving original price', async () => {
    wireCart(prisma, [
      makeItem({
        product: makeProduct({
          price: new Prisma.Decimal('100000.00'),
          discountPercent: 20,
          discountEndsAt: null,
        }),
      }),
    ]);
    const result = await service.getCart('u1');
    expect(result.items[0].unitPrice).toBe('80000.00');
    expect(result.items[0].lineTotal).toBe('160000.00');
    expect(result.items[0].product).toMatchObject({
      price: '100000.00',
      discountPercent: 20,
      discountEndsAt: null,
      finalPrice: '80000.00',
    });
    expect(result.subtotal).toBe('160000.00');
    expect(result.total).toBe('160000.00');
  });

  it('projects expired discounts as zero and uses the original price', async () => {
    wireCart(prisma, [
      makeItem({
        product: makeProduct({
          price: new Prisma.Decimal('100000.00'),
          discountPercent: 50,
          discountEndsAt: new Date('2020-01-01T00:00:00.000Z'),
        }),
      }),
    ]);
    const result = await service.getCart('u1');
    expect(result.items[0].unitPrice).toBe('100000.00');
    expect(result.items[0].product.discountPercent).toBe(0);
    expect(result.items[0].product.discountEndsAt).toBeNull();
  });

  it('creates cart if none exists', async () => {
    let created = false;
    prisma.cart.findUnique.mockImplementation(async (args: {
      where: { userId?: string };
      include?: unknown;
    }) => {
      if (args.include != null) return { ...CART_ROW, items: [] };
      if (created || args.where.userId == null) return CART_ROW;
      return null; // first ensureCart lookup: no cart yet
    });
    prisma.cart.create.mockImplementation(async () => {
      created = true;
      return CART_ROW;
    });
    const result = await service.getCart('u1');
    expect(prisma.cart.create).toHaveBeenCalledWith({ data: { userId: 'u1' } });
    expect(result.items).toEqual([]);
    expect(result.total).toBe('0.00');
  });

  it('rejects quantity <= 0', async () => {
    await expect(service.addItem('u1', 'p1', 0)).rejects.toThrow(BadRequestException);
    await expect(service.addItem('u1', 'p1', -1)).rejects.toThrow(BadRequestException);
  });

  it('rejects non-existent product', async () => {
    prisma.cart.findUnique.mockResolvedValue(CART_ROW);
    prisma.product.findUnique.mockResolvedValue(null);
    await expect(service.addItem('u1', 'missing', 1)).rejects.toThrow(NotFoundException);
  });

  it('rejects inactive product', async () => {
    prisma.cart.findUnique.mockResolvedValue(CART_ROW);
    prisma.product.findUnique.mockResolvedValue(makeProduct({ status: 'INACTIVE' }));
    await expect(service.addItem('u1', 'p1', 1)).rejects.toThrow(ConflictException);
  });

  it('rejects quantity exceeding available inventory', async () => {
    prisma.cart.findUnique.mockResolvedValue(CART_ROW);
    prisma.product.findUnique.mockResolvedValue(
      makeProduct({ inventory: { quantity: 5, reservedQuantity: 0 } }),
    );
    prisma.cartItem.findUnique.mockResolvedValue(null);
    await expect(service.addItem('u1', 'p1', 6)).rejects.toThrow(ConflictException);
  });

  it('updates quantity when within inventory', async () => {
    wireCart(prisma, [makeItem({ quantity: 3 })]);
    prisma.cartItem.findUnique.mockResolvedValue(makeItem());
    prisma.cartItem.update.mockResolvedValue({});
    const result = await service.updateItem('u1', 'ci1', 3);
    expect(prisma.cartItem.update).toHaveBeenCalledWith({
      where: { id: 'ci1' },
      data: { quantity: 3 },
    });
    expect(result.itemCount).toBe(3);
  });

  it('rejects update quantity above inventory', async () => {
    prisma.cart.findUnique.mockResolvedValue(CART_ROW);
    prisma.cartItem.findUnique.mockResolvedValue(
      makeItem({ product: makeProduct({ inventory: { quantity: 2, reservedQuantity: 0 } }) }),
    );
    await expect(service.updateItem('u1', 'ci1', 10)).rejects.toThrow(ConflictException);
  });

  it("cannot access another user's cart item (404)", async () => {
    prisma.cart.findUnique.mockResolvedValue({ ...CART_ROW, id: 'cartA' });
    prisma.cartItem.findUnique.mockResolvedValue(makeItem({ cartId: 'cartB' }));
    await expect(service.updateItem('uA', 'ci1', 1)).rejects.toThrow(NotFoundException);
    await expect(service.removeItem('uA', 'ci1')).rejects.toThrow(NotFoundException);
  });

  it('removes item', async () => {
    wireCart(prisma, []);
    prisma.cartItem.findUnique.mockResolvedValue(makeItem());
    prisma.cartItem.delete.mockResolvedValue({});
    const result = await service.removeItem('u1', 'ci1');
    expect(prisma.cartItem.delete).toHaveBeenCalledWith({ where: { id: 'ci1' } });
    expect(result.items).toEqual([]);
  });

  it('clears cart', async () => {
    wireCart(prisma, []);
    prisma.cartItem.deleteMany.mockResolvedValue({ count: 2 });
    const result = await service.clear('u1');
    expect(prisma.cartItem.deleteMany).toHaveBeenCalledWith({ where: { cartId: 'cart1' } });
    expect(result.items).toEqual([]);
  });
});
