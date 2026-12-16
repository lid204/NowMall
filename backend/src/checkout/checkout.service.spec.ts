import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CheckoutService } from './checkout.service.js';
import { ShippingService } from '../shipping/shipping.service.js';

function makePrisma() {
  return {
    cart: { findUnique: vi.fn(), create: vi.fn() },
    cartItem: { findMany: vi.fn(), findUnique: vi.fn() },
    product: { findUnique: vi.fn() },
  };
}

function makeCartItem(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ci1',
    cartId: 'cart1',
    productId: 'p1',
    quantity: 2,
    product: {
      id: 'p1',
      name: 'iPhone',
      slug: 'iphone',
      status: 'ACTIVE',
      price: new Prisma.Decimal('25990000'),
      shop: { id: 'shop1', name: 'Tech Shop', slug: 'tech', status: 'ACTIVE', latitude: null, longitude: null },
      images: [],
      inventory: { quantity: 50, reservedQuantity: 0 },
      ...(overrides.product as object | undefined),
    },
    ...Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== 'product')),
  };
}

describe('CheckoutService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let cartService: { ensureCart: ReturnType<typeof vi.fn> };
  let addresses: { resolveForCheckout: ReturnType<typeof vi.fn> };
  let shipping: ShippingService;
  let service: CheckoutService;

  beforeEach(() => {
    prisma = makePrisma();
    cartService = { ensureCart: vi.fn().mockResolvedValue({ id: 'cart1', userId: 'u1' }) };
    addresses = { resolveForCheckout: vi.fn().mockResolvedValue(null) };
    shipping = new ShippingService();
    service = new CheckoutService(prisma as never, cartService as never, shipping, addresses as never);
    vi.clearAllMocks();
    cartService.ensureCart.mockResolvedValue({ id: 'cart1', userId: 'u1' });
    addresses.resolveForCheckout.mockResolvedValue(null);
  });

  it('computes total from DB price and ignores any client total', async () => {
    prisma.cartItem.findMany.mockResolvedValue([
      makeCartItem({ id: 'ci1', productId: 'p1', quantity: 2 }),
      makeCartItem({
        id: 'ci2',
        productId: 'p2',
        quantity: 1,
        product: {
          id: 'p2',
          name: 'MacBook',
          slug: 'macbook',
          status: 'ACTIVE',
          price: new Prisma.Decimal('27990000'),
          shop: { id: 'shop1', name: 'Tech Shop', slug: 'tech', status: 'ACTIVE', latitude: null, longitude: null },
          images: [],
          inventory: { quantity: 10, reservedQuantity: 0 },
        },
      }),
    ]);
    const summary = await service.prepare('u1');
    // productAmount = 79970000, 1 shop × 30000 shipping → customerPaid = 80000000
    expect(summary.productAmount).toBe('79970000.00');
    expect(summary.subtotal).toBe('79970000.00');
    expect(summary.customerPaidAmount).toBe('80000000.00');
    expect(summary.total).toBe('80000000.00');
    expect(summary.items).toHaveLength(2);
    expect(summary.paymentMethod).toBe('VNPAY');
  });

  it('uses product-level final price before promotion and snapshots that unit price', async () => {
    prisma.cartItem.findMany.mockResolvedValue([
      makeCartItem({
        quantity: 2,
        product: {
          price: new Prisma.Decimal('100000'),
          discountPercent: 25,
          discountEndsAt: null,
        },
      }),
    ]);

    const summary = await service.prepare('u1');

    expect(summary.items[0]).toMatchObject({
      unitPrice: '75000.00',
      lineTotal: '150000.00',
    });
    expect(summary.productAmount).toBe('150000.00');
    expect(summary.subtotal).toBe('150000.00');
    expect(summary.sellerDiscountAmount).toBe('0.00');
    expect(summary.customerPaidAmount).toBe('180000.00');
  });

  it('groups multi-shop cart items by shop', async () => {
    prisma.cartItem.findMany.mockResolvedValue([
      makeCartItem({ id: 'ci1', productId: 'p1', quantity: 1 }),
      makeCartItem({
        id: 'ci3',
        productId: 'p3',
        quantity: 1,
        product: {
          id: 'p3',
          name: 'Áo thun',
          slug: 'ao-thun',
          status: 'ACTIVE',
          price: new Prisma.Decimal('199000'),
          shop: { id: 'shop2', name: 'Fashion', slug: 'fashion', status: 'ACTIVE', latitude: null, longitude: null },
          images: [],
          inventory: { quantity: 100, reservedQuantity: 0 },
        },
      }),
    ]);
    const summary = await service.prepare('u1');
    // 2 shops, each gets 30k shipping: product=26189000, customerPaid = 26189000 + 30000*2 = 26249000
    expect(summary.shops).toHaveLength(2);
    expect(summary.shops.map((s) => s.shopId).sort()).toEqual(['shop1', 'shop2']);
    expect(summary.total).toBe('26249000.00');
  });

  it('rejects empty checkout items', async () => {
    prisma.cartItem.findMany.mockResolvedValue([]);
    await expect(service.prepare('u1')).rejects.toThrow(BadRequestException);
  });

  it('rejects inactive product at checkout', async () => {
    prisma.cartItem.findMany.mockResolvedValue([
      makeCartItem({ product: { status: 'INACTIVE' } }),
    ]);
    await expect(service.prepare('u1')).rejects.toThrow(ConflictException);
  });

  it('rejects quantity above inventory', async () => {
    prisma.cartItem.findMany.mockResolvedValue([
      makeCartItem({
        quantity: 999,
        product: { inventory: { quantity: 5, reservedQuantity: 0 } },
      }),
    ]);
    await expect(service.prepare('u1')).rejects.toThrow(ConflictException);
  });

  it('rejects invalid cart item ids (must belong to cart)', async () => {
    prisma.cartItem.findMany.mockResolvedValue([makeCartItem({ id: 'ci1' })]);
    await expect(service.prepare('u1', ['ci1', 'other'])).rejects.toThrow(BadRequestException);
  });

  it('captures the delivery address snapshot for the order', async () => {
    prisma.cartItem.findMany.mockResolvedValue([makeCartItem({ id: 'ci1' })]);
    addresses.resolveForCheckout.mockResolvedValue({
      addressId: 'addr1',
      receiverName: 'Nguyễn Văn A',
      phoneNumber: '0900000000',
      province: 'Hà Nội',
      district: 'Cầu Giấy',
      ward: 'Dịch Vọng',
      streetAddress: 'Số 1 đường Láng',
    });

    const summary = await service.prepare('u1', ['ci1'], undefined, 'addr1');

    expect(addresses.resolveForCheckout).toHaveBeenCalledWith('u1', 'addr1');
    expect(summary.shippingAddress).toEqual({
      addressId: 'addr1',
      receiverName: 'Nguyễn Văn A',
      phoneNumber: '0900000000',
      province: 'Hà Nội',
      district: 'Cầu Giấy',
      ward: 'Dịch Vọng',
      streetAddress: 'Số 1 đường Láng',
    });
  });

  it('has no address snapshot when the user has no address', async () => {
    prisma.cartItem.findMany.mockResolvedValue([makeCartItem({ id: 'ci1' })]);
    const summary = await service.prepare('u1');
    expect(summary.shippingAddress).toBeNull();
  });
});
