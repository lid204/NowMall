import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FinanceService } from './finance.service.js';

/**
 * Financial ledger writes must be idempotent only for the unique-constraint
 * race (P2002). Any other database failure must surface so the surrounding
 * payment transaction rolls back — a swallowed error would mark a settlement
 * as recorded while the row is missing.
 */
describe('FinanceService.upsertOnce error handling', () => {
  let prisma: {
    financialTransaction: {
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
    platformFee: {
      findUnique: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
    };
    sellerSettlement: {
      findUnique: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
    };
  };
  let service: FinanceService;

  beforeEach(() => {
    prisma = {
      financialTransaction: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
      platformFee: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({}),
      },
      sellerSettlement: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({}),
      },
    };
    service = new FinanceService(prisma as never);
    vi.clearAllMocks();
  });

  it('ignores a P2002 unique-constraint race (idempotent duplicate)', async () => {
    prisma.financialTransaction.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    // Must not throw — the duplicate row already carries the ledger entry.
    await expect(
      service.financialTxnsForShop({
        paymentId: 'pay1',
        orderId: 'o1',
        productAmount: new Prisma.Decimal('100000'),
        sellerDiscount: new Prisma.Decimal('0'),
        adminDiscount: new Prisma.Decimal('0'),
        shippingFee: new Prisma.Decimal('0'),
        shippingDiscount: new Prisma.Decimal('0'),
        customerPaid: new Prisma.Decimal('100000'),
        platformFee: new Prisma.Decimal('5000'),
      }),
    ).resolves.toBeUndefined();
  });

  it('rethrows ordinary database failures so the payment transaction aborts', async () => {
    prisma.financialTransaction.create.mockRejectedValue(new Error('connection lost'));

    await expect(
      service.financialTxnsForShop({
        paymentId: 'pay1',
        orderId: 'o1',
        productAmount: new Prisma.Decimal('100000'),
        sellerDiscount: new Prisma.Decimal('0'),
        adminDiscount: new Prisma.Decimal('0'),
        shippingFee: new Prisma.Decimal('0'),
        shippingDiscount: new Prisma.Decimal('0'),
        customerPaid: new Prisma.Decimal('100000'),
        platformFee: new Prisma.Decimal('5000'),
      }),
    ).rejects.toThrow('connection lost');
  });

  it('rethrows non-P2002 Prisma errors (e.g. FK violation P2003)', async () => {
    prisma.financialTransaction.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Foreign key constraint failed', {
        code: 'P2003',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.financialTxnsForShop({
        paymentId: 'pay1',
        orderId: 'o1',
        productAmount: new Prisma.Decimal('100000'),
        sellerDiscount: new Prisma.Decimal('0'),
        adminDiscount: new Prisma.Decimal('0'),
        shippingFee: new Prisma.Decimal('0'),
        shippingDiscount: new Prisma.Decimal('0'),
        customerPaid: new Prisma.Decimal('100000'),
        platformFee: new Prisma.Decimal('5000'),
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('repair path recreates a missing SELLER_SETTLEMENT ledger row even when other financial rows exist', async () => {
    // Regression: the old repair gate (`txnCount < 2`) skipped the rebuild
    // whenever the order already had ≥2 financial rows, so an order with a
    // partial ledger (missing SELLER_SETTLEMENT) never got repaired and the
    // seller's escrow hold was never credited.
    prisma.platformFee.findUnique.mockResolvedValue({ orderId: 'o1' }); // fee row already present
    prisma.sellerSettlement.findUnique.mockResolvedValue({ orderId: 'o1' }); // settlement row already present

    await service.ensureFinanceForExistingOrder({
      paymentId: 'pay1',
      orderId: 'o1',
      shopId: 'shop1',
      snapshot: {
        productAmount: '200000.00',
        sellerDiscountAmount: '0.00',
        adminDiscountAmount: '0.00',
        shippingFee: '0.00',
        shippingDiscountAmount: '0.00',
        customerPaidAmount: '200000.00',
      },
      feeRate: new Prisma.Decimal('0.05'),
    });

    const createdTypes = prisma.financialTransaction.create.mock.calls.map(
      (call: [{ data: { type: string } }]) => call[0].data.type,
    );
    expect(createdTypes).toContain('SELLER_SETTLEMENT');
    expect(createdTypes).toContain('PAYMENT_RECEIVED');
    // Existing table rows are not duplicated.
    expect(prisma.platformFee.upsert).not.toHaveBeenCalled();
    expect(prisma.sellerSettlement.upsert).not.toHaveBeenCalled();
  });
});
