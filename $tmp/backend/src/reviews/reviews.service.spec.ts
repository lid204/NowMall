import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReviewsService } from './reviews.service.js';

function makePrisma() {
  return {
    review: {
      findUnique: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      aggregate: vi.fn(),
    },
    orderItem: {
      findUnique: vi.fn(),
    },
  };
}

function makeOrderItem(overrides: Record<string, unknown> = {}) {
  return {
    id: 'oi1',
    orderId: 'o1',
    productId: 'p1',
    productName: 'Product 1',
    unitPrice: new Prisma.Decimal('100000'),
    quantity: 2,
    subtotal: new Prisma.Decimal('200000'),
    createdAt: new Date(),
    order: {
      id: 'o1',
      orderCode: 'ORD-TEST-1',
      userId: 'u1',
      shopId: 'shop1',
      status: 'DELIVERED',
    },
    ...overrides,
  };
}

describe('ReviewsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: ReviewsService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new ReviewsService(prisma as never);
    vi.clearAllMocks();
  });

  // A: Create review on DELIVERED order OK
  it('creates review on DELIVERED order', async () => {
    prisma.orderItem.findUnique.mockResolvedValue(makeOrderItem());
    prisma.review.findUnique.mockResolvedValue(null); // no duplicate
    prisma.review.create.mockResolvedValue({
      id: 'rev1',
      userId: 'u1',
      productId: 'p1',
      orderId: 'o1',
      orderItemId: 'oi1',
      rating: 5,
      content: 'Great product',
      createdAt: new Date(),
      product: { id: 'p1', name: 'Product 1', slug: 'product-1' },
      user: { id: 'u1', fullName: 'User 1' },
      order: { id: 'o1', orderCode: 'ORD-TEST-1', status: 'DELIVERED' },
    });

    const result = await service.createReview('u1', {
      productId: 'p1',
      orderItemId: 'oi1',
      rating: 5,
      content: 'Great product',
    });

    expect(result.id).toBe('rev1');
    expect(result.rating).toBe(5);
    expect(prisma.review.create).toHaveBeenCalledTimes(1);
  });

  it('creates review on COMPLETED order', async () => {
    prisma.orderItem.findUnique.mockResolvedValue(
      makeOrderItem({ order: { id: 'o1', orderCode: 'ORD-TEST-1', userId: 'u1', shopId: 'shop1', status: 'COMPLETED' } }),
    );
    prisma.review.findUnique.mockResolvedValue(null);
    prisma.review.create.mockResolvedValue({
      id: 'rev-completed',
      userId: 'u1',
      productId: 'p1',
      orderId: 'o1',
      orderItemId: 'oi1',
      rating: 5,
      content: 'Completed order review',
      createdAt: new Date(),
      product: { id: 'p1', name: 'Product 1', slug: 'product-1' },
      user: { id: 'u1', fullName: 'User 1' },
      order: { id: 'o1', orderCode: 'ORD-TEST-1', status: 'COMPLETED' },
    });

    const result = await service.createReview('u1', {
      productId: 'p1',
      orderItemId: 'oi1',
      rating: 5,
      content: 'Completed order review',
    });

    expect(result.id).toBe('rev-completed');
    expect(prisma.review.create).toHaveBeenCalledTimes(1);
  });

  // B: Reject review when order is neither DELIVERED nor COMPLETED
  it('rejects review when order is not delivered or completed', async () => {
    prisma.orderItem.findUnique.mockResolvedValue(
      makeOrderItem({ order: { id: 'o1', orderCode: 'ORD-TEST-1', userId: 'u1', shopId: 'shop1', status: 'SHIPPING' } }),
    );
    await expect(
      service.createReview('u1', { productId: 'p1', orderItemId: 'oi1', rating: 4 }),
    ).rejects.toThrow(BadRequestException);
  });

  // C: Reject duplicate review
  it('rejects duplicate review for same orderItem', async () => {
    prisma.orderItem.findUnique.mockResolvedValue(makeOrderItem());
    prisma.review.findUnique.mockResolvedValue({ id: 'existing' });

    await expect(
      service.createReview('u1', { productId: 'p1', orderItemId: 'oi1', rating: 3 }),
    ).rejects.toThrow(ConflictException);
  });

  // D: Reject rating outside 1-5 — handled by DTO class-validator, not service
  // The service itself trusts the DTO; we can test it doesn't crash with valid ratings
  it('creates review with rating 1', async () => {
    prisma.orderItem.findUnique.mockResolvedValue(makeOrderItem());
    prisma.review.findUnique.mockResolvedValue(null);
    prisma.review.create.mockResolvedValue({
      id: 'rev2', userId: 'u1', productId: 'p1', orderId: 'o1', orderItemId: 'oi1',
      rating: 1, content: null, createdAt: new Date(),
      product: { id: 'p1', name: 'Product 1', slug: 'product-1' },
      user: { id: 'u1', fullName: 'User 1' },
      order: { id: 'o1', orderCode: 'ORD-TEST-1', status: 'DELIVERED' },
    });

    const result = await service.createReview('u1', { productId: 'p1', orderItemId: 'oi1', rating: 1 });
    expect(result.rating).toBe(1);
  });

  // E: Owner-only (non-owner orderItem → 404)
  it('rejects review for order not owned by user', async () => {
    prisma.orderItem.findUnique.mockResolvedValue(
      makeOrderItem({ order: { id: 'o1', orderCode: 'ORD-TEST-1', userId: 'u2', shopId: 'shop1', status: 'DELIVERED' } }),
    );
    await expect(
      service.createReview('u1', { productId: 'p1', orderItemId: 'oi1', rating: 3 }),
    ).rejects.toThrow(NotFoundException);
  });

  // F: Product reviews list paginated
  it('lists product reviews paginated', async () => {
    prisma.review.findMany.mockResolvedValue([
      { id: 'r1', userId: 'u1', productId: 'p1', orderId: 'o1', orderItemId: 'oi1', rating: 5, content: 'Good', createdAt: new Date(),
        user: { id: 'u1', fullName: 'User 1' }, product: { id: 'p1', name: 'Product 1', slug: 'p1' } },
    ]);
    prisma.review.count.mockResolvedValue(1);

    const result = await service.listProductReviews('p1', { page: 1, limit: 10 });
    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });

  // F2: My reviews list filtered by userId
  it('lists my reviews filtered by userId', async () => {
    prisma.review.findMany.mockResolvedValue([]);
    prisma.review.count.mockResolvedValue(0);

    const result = await service.listMyReviews('u1');
    expect(result.data).toHaveLength(0);
    expect(prisma.review.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1' } }),
    );
  });

  // Product rating summary
  it('returns product rating summary', async () => {
    prisma.review.aggregate.mockResolvedValue({
      _avg: { rating: 4.5 },
      _count: { rating: 3 },
    });

    const result = await service.productRatingSummary('p1');
    expect(result.count).toBe(3);
    expect(result.average).toBe('4.50');
  });

  it('returns 0 average when no reviews', async () => {
    prisma.review.aggregate.mockResolvedValue({
      _avg: { rating: null },
      _count: { rating: 0 },
    });

    const result = await service.productRatingSummary('p1');
    expect(result.count).toBe(0);
    expect(result.average).toBe('0.00');
  });
});
