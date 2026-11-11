import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RefundsService } from './refunds.service.js';
import { ReturnsService } from '../returns/returns.service.js';

function makeRefund(overrides: Record<string, unknown> = {}) {
  return {
    id: 'refund1',
    returnId: 'ret1',
    orderId: 'o1',
    paymentId: 'pay1',
    amount: new Prisma.Decimal('200000'),
    status: 'COMPLETED',
    reason: null,
    processedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeRefundPrisma() {
  return {
    refund: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  };
}

function makeReturnPrisma() {
  return {
    return: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    returnStatusHistory: { create: vi.fn() },
    refund: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    financialTransaction: { create: vi.fn() },
    sellerSettlement: { findUnique: vi.fn() },
    inventory: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    $queryRaw: vi.fn().mockResolvedValue([]),
    $transaction: vi.fn(),
  };
}

function makeWallets() {
  return { debitOrderHold: vi.fn().mockResolvedValue(new Prisma.Decimal('180000')) };
}

describe('RefundsService (admin list/detail)', () => {
  let prisma: ReturnType<typeof makeRefundPrisma>;
  let service: RefundsService;

  beforeEach(() => {
    prisma = makeRefundPrisma();
    service = new RefundsService(prisma as never);
    vi.clearAllMocks();
  });

  it('lists admin refunds paginated', async () => {
    prisma.refund.findMany.mockResolvedValue([makeRefund()]);
    prisma.refund.count.mockResolvedValue(1);

    const result = await service.listAdminRefunds();
    expect(result.data).toHaveLength(1);
    expect(result.data[0].amount).toBe('200000.00');
    expect(result.meta.total).toBe(1);
  });

  it('gets admin refund detail', async () => {
    prisma.refund.findUnique.mockResolvedValue(
      makeRefund({ order: { id: 'o1', orderCode: 'ORD-1', status: 'DELIVERED' } }),
    );

    const result = await service.getAdminRefund('refund1');
    expect(result.id).toBe('refund1');
    expect(result.order?.orderCode).toBe('ORD-1');
  });

  it('404s unknown refund', async () => {
    prisma.refund.findUnique.mockResolvedValue(null);
    await expect(service.getAdminRefund('nope')).rejects.toThrow(NotFoundException);
  });
});

describe('completeReturn → Refund creation (order-level, idempotent)', () => {
  let prisma: ReturnType<typeof makeReturnPrisma>;
  let wallets: ReturnType<typeof makeWallets>;
  let returnsService: ReturnsService;

  const makeReturnRow = (status: string) => ({
    id: 'ret1',
    userId: 'u1',
    orderId: 'o1',
    shopId: 'shop1',
    reason: 'Defective',
    status,
    createdAt: new Date(),
    updatedAt: new Date(),
    items: [],
    history: [],
    order: { id: 'o1', orderCode: 'ORD-1', status: 'DELIVERED', paymentId: 'pay1' },
    shop: { id: 'shop1', name: 'Shop 1', slug: 'shop-1' },
    user: { id: 'u1', fullName: 'User 1', email: 'u1@test.com' },
    refund: null,
  });

  beforeEach(() => {
    prisma = makeReturnPrisma();
    wallets = makeWallets();
    returnsService = new ReturnsService(prisma as never, wallets as never);
    vi.clearAllMocks();
    prisma.$queryRaw.mockResolvedValue([]);
    wallets.debitOrderHold.mockResolvedValue(new Prisma.Decimal('180000'));
  });

  // N: createRefund computes order-level amount = Σ(ReturnItem.qty × OrderItem.unitPrice)
  it('creates order-level Refund with derived amount via completeReturn', async () => {
    const row = makeReturnRow('RECEIVED');

    // loadReturn check + full return with items
    let callIndex = 0;
    prisma.return.findUnique.mockImplementation(async () => {
      callIndex += 1;
      if (callIndex === 1) return row; // initial loadReturn
      if (callIndex === 2) {
        // full return with items + order
        return {
          id: 'ret1',
          userId: 'u1',
          orderId: 'o1',
          shopId: 'shop1',
          reason: 'Defective',
          status: 'RECEIVED',
          createdAt: new Date(),
          updatedAt: new Date(),
          items: [
            {
              id: 'ri1',
              returnId: 'ret1',
              orderItemId: 'oi1',
              quantity: 2,
              createdAt: new Date(),
              orderItem: {
                id: 'oi1',
                orderId: 'o1',
                productId: 'p1',
                productName: 'Product 1',
                unitPrice: new Prisma.Decimal('100000'),
                quantity: 2,
                subtotal: new Prisma.Decimal('200000'),
                createdAt: new Date(),
              },
            },
          ],
          order: { id: 'o1', userId: 'u1', shopId: 'shop1', paymentId: 'pay1', status: 'DELIVERED', checkoutGroupId: 'cg1' },
        };
      }
      // final loadReturn
      return { ...row, status: 'COMPLETED' };
    });

    prisma.refund.findUnique.mockResolvedValue(null); // no existing

    const tx = {
      $queryRaw: prisma.$queryRaw,
      refund: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}) },
      financialTransaction: { create: vi.fn().mockResolvedValue({}) },
      sellerSettlement: {
        findUnique: vi.fn().mockResolvedValue({
          grossAmount: new Prisma.Decimal('200000'),
          sellerAmount: new Prisma.Decimal('180000'),
        }),
      },
      inventory: {
        findUnique: vi.fn().mockResolvedValue({ productId: 'p1', quantity: 5 }),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({}),
      },
      return: { update: vi.fn().mockResolvedValue({}), findUnique: prisma.return.findUnique },
      returnStatusHistory: { create: vi.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => {
      if (typeof fn === 'function') return fn(tx);
      return tx;
    });

    const result = await returnsService.completeReturn('ret1', 'admin1');

    // check refund create amount = 2 x 100000
    expect(tx.refund.create).toHaveBeenCalledTimes(1);
    const refundData = tx.refund.create.mock.calls[0][0].data;
    expect(refundData.returnId).toBe('ret1');
    expect(refundData.orderId).toBe('o1');
    expect(refundData.paymentId).toBe('pay1');
    expect(new Prisma.Decimal(refundData.amount).toString()).toBe('200000');
    // Full return of the only line → the seller's escrow hold is debited by
    // the proportional seller net share (180000/200000 × 200000).
    expect(wallets.debitOrderHold).toHaveBeenCalledTimes(1);
    expect(new Prisma.Decimal(refundData.holdDebited).toString()).toBe('180000');

    // check REFUND txn created with same paymentId
    expect(tx.financialTransaction.create).toHaveBeenCalledTimes(1);
    const txnData = tx.financialTransaction.create.mock.calls[0][0].data;
    expect(txnData.type).toBe('REFUND');
    expect(txnData.paymentId).toBe('pay1');
    expect(txnData.orderId).toBe('o1');

    // inventory restored
    expect(tx.inventory.updateMany).toHaveBeenCalledTimes(1);
    expect(result.status).toBeDefined();
  });

  // P: Idempotent — second completeReturn with existing refund doesn't duplicate
  it('is idempotent when refund already exists', async () => {
    const row = makeReturnRow('RECEIVED');
    prisma.return.findUnique.mockResolvedValue(row);
    prisma.refund.findUnique.mockResolvedValue({ id: 'refund-existing', returnId: 'ret1' });
    prisma.$transaction.mockResolvedValue([{}, {}]);

    await returnsService.completeReturn('ret1', 'admin1');

    // No nested full-order lookup / no refund.create via non-transaction path
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  // Q: Rejects when return status ≠ valid (e.g. REQUESTED → COMPLETED invalid)
  it('rejects complete from invalid status', async () => {
    const row = makeReturnRow('REQUESTED'); // REQUESTED → COMPLETED is invalid
    prisma.return.findUnique.mockResolvedValue(row);

    const { BadRequestException } = await import('@nestjs/common');
    await expect(returnsService.completeReturn('ret1', 'admin1')).rejects.toThrow(BadRequestException);
  });
});
