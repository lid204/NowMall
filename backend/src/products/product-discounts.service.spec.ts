import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductDiscountsService } from './product-discounts.service.js';

const product = {
  id: 'p1',
  shopId: 'shop1',
  price: new Prisma.Decimal('100000.00'),
  discountPercent: 20,
  discountEndsAt: null as Date | null,
};

describe('ProductDiscountsService', () => {
  let prisma: {
    product: {
      findFirst: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
    };
    livestreamProduct: { findMany: ReturnType<typeof vi.fn> };
  };
  let shops: { requireShopByOwnerId: ReturnType<typeof vi.fn> };
  let publisher: { publish: ReturnType<typeof vi.fn> };
  let service: ProductDiscountsService;

  beforeEach(() => {
    prisma = {
      product: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      livestreamProduct: { findMany: vi.fn().mockResolvedValue([]) },
    };
    shops = { requireShopByOwnerId: vi.fn().mockResolvedValue({ id: 'shop1' }) };
    publisher = { publish: vi.fn() };
    service = new ProductDiscountsService(prisma as never, shops as never, publisher as never);
  });

  it('updates only a product owned by the seller and broadcasts committed pricing', async () => {
    const end = '2099-01-01T00:00:00.000Z';
    prisma.product.findFirst.mockResolvedValue(product);
    prisma.product.update.mockResolvedValue({
      ...product,
      discountEndsAt: new Date(end),
    });
    prisma.livestreamProduct.findMany.mockResolvedValue([
      {
        livestreamId: 'ls1',
        product: { ...product, discountEndsAt: new Date(end) },
      },
    ]);

    const result = await service.sellerUpdate('seller1', 'p1', {
      discountPercent: 20,
      discountEndsAt: end,
    });

    expect(shops.requireShopByOwnerId).toHaveBeenCalledWith('seller1');
    expect(prisma.product.findFirst).toHaveBeenCalledWith({
      where: { id: 'p1', shopId: 'shop1' },
    });
    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p1' },
        data: { discountPercent: 20, discountEndsAt: new Date(end) },
      }),
    );
    expect(result).toMatchObject({
      price: '100000.00',
      discountPercent: 20,
      discountEndsAt: end,
      finalPrice: '80000.00',
    });
    expect(publisher.publish).toHaveBeenCalledWith([
      {
        livestreamId: 'ls1',
        products: [
          {
            productId: 'p1',
            price: '100000.00',
            discountPercent: 20,
            discountEndsAt: end,
            finalPrice: '80000.00',
          },
        ],
      },
    ]);
  });

  it("rejects a product from another seller's shop before writing", async () => {
    prisma.product.findFirst.mockResolvedValue(null);
    await expect(
      service.sellerUpdate('seller2', 'p1', { discountPercent: 10 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.product.update).not.toHaveBeenCalled();
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('does not publish when the update fails', async () => {
    prisma.product.findUnique.mockResolvedValue({ id: 'p1' });
    prisma.product.update.mockRejectedValue(new Error('write failed'));
    await expect(
      service.adminUpdate('p1', { discountPercent: 10 }),
    ).rejects.toThrow('write failed');
    expect(prisma.livestreamProduct.findMany).not.toHaveBeenCalled();
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('clears a discount to original price', async () => {
    prisma.product.findFirst.mockResolvedValue(product);
    prisma.product.update.mockResolvedValue({
      ...product,
      discountPercent: 0,
      discountEndsAt: null,
    });
    const result = await service.sellerClear('seller1', 'p1');
    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { discountPercent: 0, discountEndsAt: null } }),
    );
    expect(result.finalPrice).toBe('100000.00');
    expect(result.discountPercent).toBe(0);
  });

  it('seller bulk scopes every product to the seller shop', async () => {
    prisma.product.updateMany.mockResolvedValue({ count: 3 });
    const result = await service.sellerBulkUpdate('seller1', { discountPercent: 30 });
    expect(prisma.product.updateMany).toHaveBeenCalledWith({
      where: { shopId: 'shop1' },
      data: { discountPercent: 30, discountEndsAt: null },
    });
    expect(prisma.livestreamProduct.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { livestream: { status: 'LIVE' }, product: { shopId: 'shop1' } },
      }),
    );
    expect(result).toEqual({ count: 3 });
  });

  it('admin bulk updates every product platform-wide', async () => {
    prisma.product.updateMany.mockResolvedValue({ count: 7 });
    const result = await service.adminBulkUpdate({ discountPercent: 15 });
    expect(prisma.product.updateMany).toHaveBeenCalledWith({
      data: { discountPercent: 15, discountEndsAt: null },
    });
    expect(prisma.livestreamProduct.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { livestream: { status: 'LIVE' }, product: {} },
      }),
    );
    expect(result).toEqual({ count: 7 });
  });

  it('admin clear fails clearly for a missing product', async () => {
    prisma.product.findUnique.mockResolvedValue(null);
    await expect(service.adminClear('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('a realtime lookup error does not turn a committed write into an API error', async () => {
    prisma.product.findFirst.mockResolvedValue(product);
    prisma.product.update.mockResolvedValue(product);
    prisma.livestreamProduct.findMany.mockRejectedValue(new Error('lookup failed'));
    await expect(
      service.sellerUpdate('seller1', 'p1', { discountPercent: 20 }),
    ).resolves.toMatchObject({ id: 'p1' });
    expect(publisher.publish).not.toHaveBeenCalled();
  });
});
