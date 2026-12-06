import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WalletsService } from './wallets.service.js';

function makePrisma() {
  return {
    wallet: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    withdrawalRequest: {
      create: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    financialTransaction: {
      findUnique: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  };
}

function makeShops() {
  return { requireShopByOwnerId: vi.fn().mockResolvedValue({ id: 'shop1', ownerId: 'seller1' }) };
}

describe('WalletsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let shops: ReturnType<typeof makeShops>;
  let service: WalletsService;

  beforeEach(() => {
    prisma = makePrisma();
    shops = makeShops();
    service = new WalletsService(prisma as never, shops as never);
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
    prisma.wallet.updateMany.mockResolvedValue({ count: 1 });
    prisma.wallet.createMany.mockResolvedValue({ count: 0 });
    prisma.withdrawalRequest.updateMany.mockResolvedValue({ count: 1 });
    prisma.financialTransaction.updateMany.mockResolvedValue({ count: 1 });
  });

  // ── Seller wallet ────────────────────────────────────────────────────

  it('returns the seller wallet with balance, holdBalance and pendingBalance', async () => {
    prisma.wallet.upsert.mockResolvedValue({
      id: 'w1',
      shopId: 'shop1',
      balance: new Prisma.Decimal('1200.00'),
      holdBalance: new Prisma.Decimal('700.00'),
      pendingBalance: new Prisma.Decimal('300.00'),
    });

    const wallet = await service.getSellerWallet('seller1');

    expect(wallet.balance).toBe('1200.00');
    expect(wallet.holdBalance).toBe('700.00');
    expect(wallet.pendingBalance).toBe('300.00');
    expect(prisma.wallet.upsert).toHaveBeenCalledWith({
      where: { shopId: 'shop1' },
      create: { shopId: 'shop1' },
      update: {},
    });
  });

  it('404s when the seller has no shop', async () => {
    shops.requireShopByOwnerId.mockRejectedValue(new NotFoundException('Shop not found for seller'));
    await expect(service.getSellerWallet('seller1')).rejects.toThrow(NotFoundException);
  });

  // ── Withdrawal creation ──────────────────────────────────────────────

  it('moves the amount from balance to pendingBalance when creating a withdrawal', async () => {
    prisma.withdrawalRequest.create.mockResolvedValue({
      id: 'wr1',
      shopId: 'shop1',
      amount: new Prisma.Decimal('500.00'),
      status: 'PENDING',
    });

    const result = await service.createWithdrawal('seller1', {
      amount: 500,
      bankName: 'Vietcombank',
      accountNumber: '0123456789',
      accountName: 'Shop One',
    });

    expect(result.amount).toBe('500.00');
    expect(prisma.wallet.updateMany).toHaveBeenCalledWith({
      where: { shopId: 'shop1', balance: { gte: new Prisma.Decimal('500') } },
      data: {
        balance: { decrement: new Prisma.Decimal('500') },
        pendingBalance: { increment: new Prisma.Decimal('500') },
      },
    });
  });

  it('rejects a withdrawal larger than the wallet balance', async () => {
    prisma.wallet.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.createWithdrawal('seller1', {
        amount: 999999,
        bankName: 'Vietcombank',
        accountNumber: '0123456789',
        accountName: 'Shop One',
      }),
    ).rejects.toThrow(ConflictException);

    expect(prisma.withdrawalRequest.create).not.toHaveBeenCalled();
  });

  it('rejects a non-positive withdrawal amount', async () => {
    await expect(
      service.createWithdrawal('seller1', {
        amount: 0,
        bankName: 'Vietcombank',
        accountNumber: '0123456789',
        accountName: 'Shop One',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  // ── Withdrawal transitions ───────────────────────────────────────────

  it('approves a PENDING withdrawal without touching balances', async () => {
    prisma.withdrawalRequest.findUnique.mockResolvedValue({
      id: 'wr1',
      shopId: 'shop1',
      amount: new Prisma.Decimal('500.00'),
      status: 'PENDING',
    });
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue({
      id: 'wr1',
      shopId: 'shop1',
      amount: new Prisma.Decimal('500.00'),
      status: 'APPROVED',
    });

    const result = await service.approveWithdrawal('wr1', { adminNote: 'ok' });

    expect(result.status).toBe('APPROVED');
    expect(prisma.withdrawalRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 'wr1', status: 'PENDING' },
      data: { status: 'APPROVED', adminNote: 'ok' },
    });
    // Approve moves no money.
    expect(prisma.wallet.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a PENDING withdrawal and restores the amount to balance', async () => {
    prisma.withdrawalRequest.findUnique.mockResolvedValue({
      id: 'wr1',
      shopId: 'shop1',
      amount: new Prisma.Decimal('500.00'),
      status: 'PENDING',
    });
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue({
      id: 'wr1',
      shopId: 'shop1',
      amount: new Prisma.Decimal('500.00'),
      status: 'REJECTED',
    });

    const result = await service.rejectWithdrawal('wr1', {});

    expect(result.status).toBe('REJECTED');
    expect(prisma.wallet.updateMany).toHaveBeenCalledWith({
      where: { shopId: 'shop1', pendingBalance: { gte: new Prisma.Decimal('500.00') } },
      data: {
        pendingBalance: { decrement: new Prisma.Decimal('500.00') },
        balance: { increment: new Prisma.Decimal('500.00') },
      },
    });
  });

  it('completes an APPROVED withdrawal by deducting the pending balance', async () => {
    prisma.withdrawalRequest.findUnique.mockResolvedValue({
      id: 'wr1',
      shopId: 'shop1',
      amount: new Prisma.Decimal('500.00'),
      status: 'APPROVED',
    });
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue({
      id: 'wr1',
      shopId: 'shop1',
      amount: new Prisma.Decimal('500.00'),
      status: 'COMPLETED',
    });

    const result = await service.completeWithdrawal('wr1', {});

    expect(result.status).toBe('COMPLETED');
    expect(prisma.wallet.updateMany).toHaveBeenCalledWith({
      where: { shopId: 'shop1', pendingBalance: { gte: new Prisma.Decimal('500.00') } },
      data: { pendingBalance: { decrement: new Prisma.Decimal('500.00') } },
    });
  });

  it('rejects a repeated transition on an already-finalized withdrawal', async () => {
    prisma.withdrawalRequest.findUnique.mockResolvedValue({
      id: 'wr1',
      shopId: 'shop1',
      amount: new Prisma.Decimal('500.00'),
      status: 'APPROVED',
    });
    prisma.withdrawalRequest.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.approveWithdrawal('wr1', {})).rejects.toThrow(ConflictException);
  });

  it('404s for an unknown withdrawal', async () => {
    prisma.withdrawalRequest.findUnique.mockResolvedValue(null);
    await expect(service.approveWithdrawal('ghost', {})).rejects.toThrow(NotFoundException);
  });

  it('never drives the pending balance negative', async () => {
    prisma.withdrawalRequest.findUnique.mockResolvedValue({
      id: 'wr1',
      shopId: 'shop1',
      amount: new Prisma.Decimal('500.00'),
      status: 'APPROVED',
    });
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue({});
    // The conditional update matches nothing → no negative balance is possible.
    prisma.wallet.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.completeWithdrawal('wr1', {})).rejects.toThrow(ConflictException);
    expect(prisma.wallet.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ pendingBalance: { gte: new Prisma.Decimal('500.00') } }),
      }),
    );
  });

  // ── Listing ──────────────────────────────────────────────────────────

  it('lists only the seller own withdrawals', async () => {
    prisma.withdrawalRequest.findMany.mockResolvedValue([
      { id: 'wr1', shopId: 'shop1', amount: new Prisma.Decimal('100.00'), status: 'PENDING' },
    ]);
    prisma.withdrawalRequest.count.mockResolvedValue(1);

    const result = await service.listSellerWithdrawals('seller1', {});

    expect(result.data).toHaveLength(1);
    expect(result.data[0].amount).toBe('100.00');
    expect(prisma.withdrawalRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { shopId: 'shop1', status: undefined } }),
    );
  });

  it('lists all withdrawals for admin', async () => {
    prisma.withdrawalRequest.findMany.mockResolvedValue([]);
    prisma.withdrawalRequest.count.mockResolvedValue(0);

    const result = await service.listAdminWithdrawals({ status: 'PENDING' });

    expect(result.meta.total).toBe(0);
    expect(prisma.withdrawalRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'PENDING' } }),
    );
  });

  // ── Wallet credit idempotency ───────────────────────────────────────

  it('credits the wallet once into escrow and marks the settlement ledger row', async () => {
    prisma.financialTransaction.findUnique.mockResolvedValue({ id: 'ft1', reference: null });

    const credited = await service.creditOrderSettlement(
      'pay1',
      'o1',
      'shop1',
      new Prisma.Decimal('190000.00'),
      prisma as never,
    );

    expect(credited).toBe(true);
    // Escrow marker on the settlement ledger row.
    expect(prisma.financialTransaction.updateMany).toHaveBeenCalledWith({
      where: { id: 'ft1', reference: null },
      data: { reference: 'WALLET_HOLD:o1' },
    });
    // New credits land in holdBalance (escrow), not the withdrawable balance.
    expect(prisma.wallet.upsert).toHaveBeenCalledWith({
      where: { shopId: 'shop1' },
      create: {
        shopId: 'shop1',
        balance: new Prisma.Decimal(0),
        holdBalance: new Prisma.Decimal('190000.00'),
        pendingBalance: new Prisma.Decimal(0),
      },
      update: { holdBalance: { increment: new Prisma.Decimal('190000.00') } },
    });
  });

  it('does not credit twice when the ledger row already carries the hold marker', async () => {
    prisma.financialTransaction.findUnique.mockResolvedValue({
      id: 'ft1',
      reference: 'WALLET_HOLD:o1',
    });

    const credited = await service.creditOrderSettlement(
      'pay1',
      'o1',
      'shop1',
      new Prisma.Decimal('190000.00'),
      prisma as never,
    );

    expect(credited).toBe(false);
    expect(prisma.financialTransaction.updateMany).not.toHaveBeenCalled();
    expect(prisma.wallet.updateMany).not.toHaveBeenCalled();
  });

  it('does not re-credit legacy orders already settled into balance', async () => {
    prisma.financialTransaction.findUnique.mockResolvedValue({
      id: 'ft1',
      reference: 'WALLET_CREDIT:o1',
    });

    const credited = await service.creditOrderSettlement(
      'pay1',
      'o1',
      'shop1',
      new Prisma.Decimal('190000.00'),
      prisma as never,
    );

    expect(credited).toBe(false);
    expect(prisma.financialTransaction.updateMany).not.toHaveBeenCalled();
    expect(prisma.wallet.updateMany).not.toHaveBeenCalled();
  });

  it('does not credit when a concurrent transaction already claimed the row', async () => {
    prisma.financialTransaction.findUnique.mockResolvedValue({ id: 'ft1', reference: null });
    prisma.financialTransaction.updateMany.mockResolvedValue({ count: 0 });

    const credited = await service.creditOrderSettlement(
      'pay1',
      'o1',
      'shop1',
      new Prisma.Decimal('190000.00'),
      prisma as never,
    );

    expect(credited).toBe(false);
    expect(prisma.wallet.updateMany).not.toHaveBeenCalled();
  });

  it('ignores a non-positive credit amount', async () => {
    const credited = await service.creditOrderSettlement(
      'pay1',
      'o1',
      'shop1',
      new Prisma.Decimal('0'),
      prisma as never,
    );
    expect(credited).toBe(false);
    expect(prisma.financialTransaction.findUnique).not.toHaveBeenCalled();
  });

  it('creates the wallet on the first credit', async () => {
    prisma.financialTransaction.findUnique.mockResolvedValue({ id: 'ft1', reference: null });
    prisma.wallet.upsert.mockResolvedValue({
      id: 'w1',
      shopId: 'shop1',
      balance: new Prisma.Decimal(0),
      holdBalance: new Prisma.Decimal('190000.00'),
      pendingBalance: new Prisma.Decimal(0),
    });

    await service.creditOrderSettlement(
      'pay1',
      'o1',
      'shop1',
      new Prisma.Decimal('190000.00'),
      prisma as never,
    );

    // One atomic upsert: either create-with-amount or increment — never a
    // createMany/updateMany gap that could mutate zero wallet rows.
    expect(prisma.wallet.upsert).toHaveBeenCalledWith({
      where: { shopId: 'shop1' },
      create: {
        shopId: 'shop1',
        balance: new Prisma.Decimal(0),
        holdBalance: new Prisma.Decimal('190000.00'),
        pendingBalance: new Prisma.Decimal(0),
      },
      update: { holdBalance: { increment: new Prisma.Decimal('190000.00') } },
    });
    expect(prisma.wallet.createMany).not.toHaveBeenCalled();
    expect(prisma.wallet.updateMany).not.toHaveBeenCalled();
  });

  it('increments the existing wallet hold via upsert', async () => {
    prisma.financialTransaction.findUnique.mockResolvedValue({ id: 'ft1', reference: null });
    prisma.wallet.upsert.mockResolvedValue({
      id: 'w1',
      shopId: 'shop1',
      balance: new Prisma.Decimal(0),
      holdBalance: new Prisma.Decimal('380000.00'),
      pendingBalance: new Prisma.Decimal(0),
    });

    await service.creditOrderSettlement(
      'pay1',
      'o1',
      'shop1',
      new Prisma.Decimal('190000.00'),
      prisma as never,
    );

    expect(prisma.wallet.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.wallet.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { holdBalance: { increment: new Prisma.Decimal('190000.00') } },
      }),
    );
  });

  it('propagates wallet write failures so the payment transaction rolls back', async () => {
    prisma.financialTransaction.findUnique.mockResolvedValue({ id: 'ft1', reference: null });
    prisma.wallet.upsert.mockRejectedValue(new Error('wallet write failed'));

    await expect(
      service.creditOrderSettlement('pay1', 'o1', 'shop1', new Prisma.Decimal('190000.00'), prisma as never),
    ).rejects.toThrow('wallet write failed');
    // The failure surfaces instead of being swallowed — the caller's
    // transaction (payment success, orders, inventory, cart) rolls back.
  });

  // ── Escrow release on COMPLETED ──────────────────────────────────────

  function makeReleaseTx(overrides: {
    settlementReference?: string | null;
    holdDebited?: Prisma.Decimal;
    holdBalance?: Prisma.Decimal;
  } = {}) {
    return {
      financialTransaction: {
        findFirst: vi.fn().mockResolvedValue(
          overrides.settlementReference === undefined
            ? null
            : { reference: overrides.settlementReference },
        ),
      },
      refund: {
        aggregate: vi.fn().mockResolvedValue({
          _sum: { holdDebited: overrides.holdDebited ?? new Prisma.Decimal(0) },
        }),
      },
      wallet: {
        findUnique: vi.fn().mockResolvedValue({
          holdBalance: overrides.holdBalance ?? new Prisma.Decimal('200000.00'),
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
  }

  it('releases sellerAmount minus refund debits from hold to balance on completion', async () => {
    const tx = makeReleaseTx({
      settlementReference: 'WALLET_HOLD:o1',
      holdDebited: new Prisma.Decimal('10000.00'),
    });

    const released = await service.releaseOrderHold(
      'pay1',
      'o1',
      'shop1',
      new Prisma.Decimal('190000.00'),
      tx as never,
    );

    expect(released.toNumber()).toBe(180000);
    expect(tx.wallet.updateMany).toHaveBeenCalledWith({
      where: { shopId: 'shop1', holdBalance: { gte: new Prisma.Decimal('180000.00') } },
      data: {
        holdBalance: { decrement: new Prisma.Decimal('180000.00') },
        balance: { increment: new Prisma.Decimal('180000.00') },
      },
    });
  });

  it('releases nothing for a legacy pre-escrow order (funds already in balance)', async () => {
    const tx = makeReleaseTx({ settlementReference: 'WALLET_CREDIT:o1' });

    const released = await service.releaseOrderHold(
      'pay1',
      'o1',
      'shop1',
      new Prisma.Decimal('190000.00'),
      tx as never,
    );

    expect(released.toNumber()).toBe(0);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });

  it('aborts completion when the settlement ledger row exists without its escrow hold claim', async () => {
    // A modern settlement row with a null reference means the hold was never
    // credited (partial repair / data corruption). Completing silently would
    // strand the seller's money, so the whole completion must roll back.
    const tx = makeReleaseTx({ settlementReference: null });

    await expect(
      service.releaseOrderHold('pay1', 'o1', 'shop1', new Prisma.Decimal('190000.00'), tx as never),
    ).rejects.toThrow(ConflictException);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });

  it('aborts completion when the settlement ledger row is missing entirely', async () => {
    const tx = makeReleaseTx();

    await expect(
      service.releaseOrderHold('pay1', 'o1', 'shop1', new Prisma.Decimal('190000.00'), tx as never),
    ).rejects.toThrow(ConflictException);
    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
  });
});
