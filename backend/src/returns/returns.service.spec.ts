import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReturnsService } from './returns.service.js';

function makeReturn(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ret1',
    userId: 'u1',
    orderId: 'o1',
    shopId: 'shop1',
    reason: 'Defective product',
    status: 'REQUESTED',
    createdAt: new Date(),
    updatedAt: new Date(),
    items: [],
    history: [],
    order: { id: 'o1', orderCode: 'ORD-1', status: 'DELIVERED', paymentId: 'pay1' },
    shop: { id: 'shop1', name: 'Shop 1', slug: 'shop-1' },
    user: { id: 'u1', fullName: 'User 1', email: 'u1@test.com' },
    refund: null,
    ...overrides,
  };
}

function makePrisma() {
  return {
    order: { findUnique: vi.fn() },
    return: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
    returnItem: { create: vi.fn() },
    returnStatusHistory: { create: vi.fn() },
    refund: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    financialTransaction: { create: vi.fn() },
    inventory: { findUnique: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(),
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
    ...overrides,
  };
}

describe('ReturnsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: ReturnsService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new ReturnsService(prisma as never);
    vi.clearAllMocks();
  });

  // G: Create return on DELIVERED order OK
  it('creates return on DELIVERED order', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'o1', userId: 'u1', shopId: 'shop1', status: 'DELIVERED',
      updatedAt: new Date(),
      items: [makeOrderItem()],
    });
    prisma.return.findFirst.mockResolvedValue(null); // no active return
    const ret = makeReturn();
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => {
      if (typeof fn === 'function') {
        return fn({
          return: { create: vi.fn().mockResolvedValue(ret), findUnique: vi.fn().mockResolvedValue(ret) },
          returnItem: { create: vi.fn() },
          returnStatusHistory: { create: vi.fn() },
        });
      }
      return prisma;
    });

    const result = await service.createReturn('u1', {
      orderId: 'o1',
      items: [{ orderItemId: 'oi1', quantity: 1 }],
      reason: 'Defective',
    });
    expect(result.status).toBe('REQUESTED');
  });

  // H: Reject when order not eligible
  it('rejects return on non-DELIVERED order', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'o1', userId: 'u1', shopId: 'shop1', status: 'SHIPPING',
      updatedAt: new Date(), items: [makeOrderItem()],
    });
    await expect(
      service.createReturn('u1', { orderId: 'o1', items: [{ orderItemId: 'oi1', quantity: 1 }], reason: 'Test' }),
    ).rejects.toThrow(BadRequestException);
  });

  // I: Reject second active return on same order
  it('rejects second active return on same order', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'o1', userId: 'u1', shopId: 'shop1', status: 'DELIVERED',
      updatedAt: new Date(), items: [makeOrderItem()],
    });
    prisma.return.findFirst.mockResolvedValue({ id: 'existing-return' }); // active return exists

    await expect(
      service.createReturn('u1', { orderId: 'o1', items: [{ orderItemId: 'oi1', quantity: 1 }], reason: 'Test' }),
    ).rejects.toThrow(ConflictException);
  });

  // J: Reject return-item quantity > original OrderItem quantity
  it('rejects return item quantity exceeding original order quantity', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'o1', userId: 'u1', shopId: 'shop1', status: 'DELIVERED',
      updatedAt: new Date(), items: [makeOrderItem({ quantity: 2 })],
    });
    prisma.return.findFirst.mockResolvedValue(null);

    await expect(
      service.createReturn('u1', { orderId: 'o1', items: [{ orderItemId: 'oi1', quantity: 5 }], reason: 'Test' }),
    ).rejects.toThrow(BadRequestException);
  });

  // K: State machine valid transition
  it('allows valid return state transitions', async () => {
    const row = makeReturn({ status: 'REQUESTED' });
    prisma.return.findUnique.mockResolvedValue(row);
    prisma.$transaction.mockResolvedValue([{}, {}]);

    // approveTransition uses transition() which does $transaction
    await service.approveReturn('shop1', 'ret1', 's1');
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('rejects invalid return state transition', async () => {
    const row = makeReturn({ status: 'COMPLETED' });
    prisma.return.findUnique.mockResolvedValue(row);

    await expect(service.approveReturn('shop1', 'ret1', 's1')).rejects.toThrow(BadRequestException);
  });

  // L: Seller ownership — cross-shop 403
  it('rejects seller action on return from different shop', async () => {
    const row = makeReturn({ shopId: 'shop1' });
    prisma.return.findUnique.mockResolvedValue(row);

    await expect(service.approveReturn('shop2', 'ret1', 's2')).rejects.toThrow(ForbiddenException);
  });

  // M: User cancel own pending return
  it('allows user to cancel own pending return', async () => {
    const row = makeReturn({ status: 'REQUESTED', userId: 'u1' });
    prisma.return.findUnique.mockResolvedValue(row);
    prisma.$transaction.mockResolvedValue([{}, {}]);

    await service.cancelMyReturn('u1', 'ret1');
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('rejects cancel from non-owner', async () => {
    const row = makeReturn({ status: 'REQUESTED', userId: 'u1' });
    prisma.return.findUnique.mockResolvedValue(row);

    await expect(service.cancelMyReturn('u2', 'ret1')).rejects.toThrow(NotFoundException);
  });

  // Admin list
  it('lists admin returns', async () => {
    prisma.return.findMany.mockResolvedValue([makeReturn()]);
    prisma.return.count.mockResolvedValue(1);

    const result = await service.listAdminReturns();
    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });

  // Seller list
  it('lists shop returns', async () => {
    prisma.return.findMany.mockResolvedValue([makeReturn()]);
    prisma.return.count.mockResolvedValue(1);

    const result = await service.listShopReturns('shop1');
    expect(result.data).toHaveLength(1);
  });
});
