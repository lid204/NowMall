import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { WithdrawalStatus } from '@prisma/client';
import { Prisma, PrismaClient } from '@prisma/client';
import { serializeDecimal } from '../common/serializers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ShopsService } from '../shops/shops.service.js';
import type {
  CreateWithdrawalDto,
  ReviewWithdrawalDto,
  WithdrawalQueryDto,
} from './dto/wallet.dto.js';

export const WALLET_CREDIT_PREFIX = 'WALLET_CREDIT:';
export const WALLET_HOLD_PREFIX = 'WALLET_HOLD:';

/**
 * Per-order escrow state, derived from the order's SELLER_SETTLEMENT ledger
 * marker — the only reliable per-order truth (Wallet.holdBalance is shop-wide
 * and cannot say whether ONE order was credited).
 *  - HELD: funds sit in escrow (holdBalance), released on COMPLETED;
 *  - LEGACY_CREDITED: pre-escrow order, funds already in withdrawable balance;
 *  - NOT_CREDITED: no ledger row, or one without a recognizable claim — the
 *    escrow hold for this order was never credited.
 */
export type OrderEscrowStatus = 'NOT_CREDITED' | 'HELD' | 'LEGACY_CREDITED';

export function classifyEscrowReference(
  reference: string | null | undefined,
  orderId: string,
): OrderEscrowStatus {
  if (reference === `${WALLET_HOLD_PREFIX}${orderId}`) return 'HELD';
  if (reference === `${WALLET_CREDIT_PREFIX}${orderId}`) return 'LEGACY_CREDITED';
  return 'NOT_CREDITED';
}

function serializeWallet<T extends {
  balance: Prisma.Decimal;
  holdBalance: Prisma.Decimal;
  pendingBalance: Prisma.Decimal;
}>(row: T) {
  return {
    ...row,
    balance: serializeDecimal(row.balance),
    holdBalance: serializeDecimal(row.holdBalance),
    pendingBalance: serializeDecimal(row.pendingBalance),
  };
}

function serializeWithdrawal<T extends { amount: Prisma.Decimal }>(row: T) {
  return { ...row, amount: serializeDecimal(row.amount) };
}

/** Prisma unique-constraint error (P2002) — used for idempotent inserts. */
function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

@Injectable()
export class WalletsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shops: ShopsService,
  ) {}

  async getSellerWallet(ownerId: string) {
    const shop = await this.shops.requireShopByOwnerId(ownerId);
    const wallet = await this.prisma.wallet.upsert({
      where: { shopId: shop.id },
      create: { shopId: shop.id },
      update: {},
    });
    return serializeWallet(wallet);
  }

  async createWithdrawal(ownerId: string, dto: CreateWithdrawalDto) {
    const shop = await this.shops.requireShopByOwnerId(ownerId);
    const amount = new Prisma.Decimal(dto.amount);
    if (!amount.gt(0)) {
      throw new BadRequestException('Withdrawal amount must be positive');
    }

    const txHost = this.prisma as unknown as PrismaClient;
    const request = await txHost.$transaction(async (tx) => {
      await tx.wallet.upsert({
        where: { shopId: shop.id },
        create: { shopId: shop.id },
        update: {},
      });
      const moved = await tx.wallet.updateMany({
        where: { shopId: shop.id, balance: { gte: amount } },
        data: {
          balance: { decrement: amount },
          pendingBalance: { increment: amount },
        },
      });
      if (moved.count !== 1) {
        throw new ConflictException('Insufficient wallet balance');
      }
      return tx.withdrawalRequest.create({
        data: {
          shopId: shop.id,
          amount,
          bankName: dto.bankName.trim(),
          accountNumber: dto.accountNumber.trim(),
          accountName: dto.accountName.trim(),
        },
      });
    });
    return serializeWithdrawal(request);
  }

  async listSellerWithdrawals(ownerId: string, query: WithdrawalQueryDto) {
    const shop = await this.shops.requireShopByOwnerId(ownerId);
    return this.listWithdrawals({ shopId: shop.id, status: query.status }, query);
  }

  async listAdminWithdrawals(query: WithdrawalQueryDto) {
    return this.listWithdrawals(
      query.status == null ? {} : { status: query.status },
      query,
      true,
    );
  }

  async approveWithdrawal(id: string, dto: ReviewWithdrawalDto) {
    return this.transitionWithdrawal(id, 'PENDING', 'APPROVED', dto.adminNote);
  }

  async rejectWithdrawal(id: string, dto: ReviewWithdrawalDto) {
    return this.transitionWithdrawal(id, 'PENDING', 'REJECTED', dto.adminNote, 'RESTORE');
  }

  async completeWithdrawal(id: string, dto: ReviewWithdrawalDto) {
    return this.transitionWithdrawal(id, 'APPROVED', 'COMPLETED', dto.adminNote, 'DEDUCT_PENDING');
  }

  /**
   * Credit the seller net amount of one order, exactly once.
   *
   * Idempotency: the order's own `SELLER_SETTLEMENT` financial transaction is
   * the ledger row. Its nullable `reference` column is claimed with a
   * compare-and-set (`updateMany` on the row's current reference value), so
   * two concurrent callbacks can never both credit the wallet, and a repeat
   * IPN/return callback finds the marker already set and does nothing.
   *
   * Escrow: new credits go into `holdBalance` (marker `WALLET_HOLD:<orderId>`)
   * and are only released to the withdrawable `balance` when the order
   * reaches COMPLETED (see `releaseOrderHold`). Orders credited before escrow
   * shipped carry the legacy `WALLET_CREDIT:<orderId>` marker — their funds
   * already sit in `balance`, so this method never touches them again and
   * completion must not re-credit them either.
   *
   * The wallet increment happens in the caller's transaction, so a failed
   * order creation rolls the credit back with it.
   */
  async creditOrderSettlement(
    paymentId: string,
    orderId: string,
    shopId: string,
    amount: Prisma.Decimal,
    client: Prisma.TransactionClient,
  ): Promise<boolean> {
    if (!amount.gt(0)) return false;

    const settlementType = 'SELLER_SETTLEMENT' as const;
    const marker = `${WALLET_HOLD_PREFIX}${orderId}`;
    const legacyMarker = `${WALLET_CREDIT_PREFIX}${orderId}`;
    const where = {
      paymentId_orderId_type: { paymentId, orderId, type: settlementType },
    } as const;

    let row = await client.financialTransaction.findUnique({
      where,
      select: { id: true, reference: true },
    });

    if (row == null) {
      // No settlement ledger row yet: create it with the credit marker already
      // set. The insert itself is the claim (the unique index on
      // paymentId+orderId+type prevents a second ledger row), so a concurrent
      // duplicate callback loses the race and does not credit the wallet.
      try {
        await client.financialTransaction.create({
          data: {
            id: this.newId(),
            paymentId,
            orderId,
            type: settlementType,
            amount,
            status: 'COMPLETED',
            reference: marker,
          },
        });
        await this.creditWallet(shopId, amount, client);
        return true;
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        row = await client.financialTransaction.findUnique({
          where,
          select: { id: true, reference: true },
        });
        if (row == null) return false;
      }
    }

    if (row.reference === marker) return false;
    // Legacy order: funds were credited straight into `balance` before escrow
    // existed. Never re-credit, never move them — completion is bookkeeping only.
    if (row.reference === legacyMarker) return false;

    // Compare-and-set on the row's current reference value: only one
    // concurrent caller can flip it to the marker.
    const claimed = await client.financialTransaction.updateMany({
      where: { id: row.id, reference: row.reference },
      data: { reference: marker },
    });
    if (claimed.count !== 1) return false;

    await this.creditWallet(shopId, amount, client);
    return true;
  }

  /**
   * Release an order's escrowed seller funds from `holdBalance` into the
   * withdrawable `balance`. Called when the order reaches COMPLETED.
   *
   * Returns the amount actually released:
   *  - legacy marker (`WALLET_CREDIT:`) or never-credited (null reference):
   *    0 — nothing is in escrow for this order;
   *  - hold marker (`WALLET_HOLD:`): `sellerAmount` minus the hold debits
   *    already consumed by executed refunds (Refund.holdDebited), floored at 0.
   *
   * Callers must hold the order row lock (see OrdersService.completeOrder) so
   * this serializes against concurrent refund debits.
   */
  async releaseOrderHold(
    paymentId: string,
    orderId: string,
    shopId: string,
    sellerAmount: Prisma.Decimal,
    client: Prisma.TransactionClient,
  ): Promise<Prisma.Decimal> {
    const settlementTxn = await client.financialTransaction.findFirst({
      where: { orderId, type: 'SELLER_SETTLEMENT' },
      select: { reference: true },
    });
    const expectedHoldMarker = `${WALLET_HOLD_PREFIX}${orderId}`;
    const legacyMarker = `${WALLET_CREDIT_PREFIX}${orderId}`;
    if (settlementTxn?.reference === legacyMarker) {
      // Pre-escrow order: the seller was credited directly into `balance`.
      return new Prisma.Decimal(0);
    }
    if (settlementTxn?.reference !== expectedHoldMarker) {
      // A missing settlement ledger row, or one without its hold claim
      // (partial repair / data corruption), would complete the order as
      // SETTLED while silently stranding seller funds. Abort the whole
      // completion transaction and surface the invariant instead.
      throw new ConflictException('Seller escrow hold was not credited — completion aborted');
    }

    const refundAgg = await client.refund.aggregate({
      where: { orderId },
      _sum: { holdDebited: true },
    });
    const alreadyDebited = new Prisma.Decimal(refundAgg._sum.holdDebited ?? 0);
    const release = sellerAmount.minus(alreadyDebited);
    if (!release.gt(0)) return new Prisma.Decimal(0);

    const wallet = await client.wallet.findUnique({
      where: { shopId },
      select: { holdBalance: true },
    });
    const available = wallet?.holdBalance ?? new Prisma.Decimal(0);
    const releasable = release.gt(available) ? available : release;
    if (!releasable.gt(0)) return new Prisma.Decimal(0);

    const moved = await client.wallet.updateMany({
      where: { shopId, holdBalance: { gte: releasable } },
      data: {
        holdBalance: { decrement: releasable },
        balance: { increment: releasable },
      },
    });
    if (moved.count !== 1) {
      // The conditional update is the last line of defence; reaching this
      // means the hold changed under us — abort the whole completion so the
      // scheduler retries instead of silently losing funds.
      throw new ConflictException('Wallet hold balance changed concurrently — completion aborted');
    }
    return releasable;
  }

  /**
   * Debit a refund from the shop's escrow hold. Conditional on the hold
   * actually covering the amount: returns the amount really debited (may be
   * less than requested when the hold is short — the caller records exactly
   * that on Refund.holdDebited). Never drives `holdBalance` negative.
   */
  async debitOrderHold(
    shopId: string,
    amount: Prisma.Decimal,
    client: Prisma.TransactionClient,
  ): Promise<Prisma.Decimal> {
    if (!amount.gt(0)) return new Prisma.Decimal(0);
    const wallet = await client.wallet.findUnique({
      where: { shopId },
      select: { holdBalance: true },
    });
    const available = wallet?.holdBalance ?? new Prisma.Decimal(0);
    const debitable = amount.gt(available) ? available : amount;
    if (!debitable.gt(0)) return new Prisma.Decimal(0);
    const moved = await client.wallet.updateMany({
      where: { shopId, holdBalance: { gte: debitable } },
      data: { holdBalance: { decrement: debitable } },
    });
    if (moved.count !== 1) {
      throw new ConflictException('Wallet hold balance changed concurrently — refund aborted');
    }
    return debitable;
  }

  /**
   * Increment a wallet balance, creating the wallet on first credit.
   * Escrow credits land in `holdBalance`; the legacy `balance` path is kept
   * for any historical caller that must reproduce pre-escrow behaviour.
   */
  private async creditWallet(
    shopId: string,
    amount: Prisma.Decimal,
    client: Prisma.TransactionClient,
    target: 'hold' | 'balance' = 'hold',
  ): Promise<void> {
    // One atomic upsert guarantees that either the wallet is created with the
    // credit or the existing row is incremented exactly once. In particular,
    // there is no createMany/updateMany gap that could leave the settlement
    // marker claimed while silently updating zero wallet rows.
    await client.wallet.upsert({
      where: { shopId },
      create: {
        shopId,
        balance: target === 'balance' ? amount : new Prisma.Decimal(0),
        holdBalance: target === 'hold' ? amount : new Prisma.Decimal(0),
        pendingBalance: new Prisma.Decimal(0),
      },
      update:
        target === 'hold'
          ? { holdBalance: { increment: amount } }
          : { balance: { increment: amount } },
    });
  }

  private newId(): string {
    return (
      Math.random().toString(36).slice(2, 10) +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 6)
    );
  }

  private async listWithdrawals(
    where: Prisma.WithdrawalRequestWhereInput,
    query: WithdrawalQueryDto,
    includeShop = false,
  ) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(50, Math.max(1, query.limit ?? 20));
    const [rows, total] = await Promise.all([
      this.prisma.withdrawalRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        ...(includeShop
          ? { include: { shop: { select: { id: true, name: true, slug: true } } } }
          : {}),
      }),
      this.prisma.withdrawalRequest.count({ where }),
    ]);
    return {
      data: rows.map(serializeWithdrawal),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  private async transitionWithdrawal(
    id: string,
    from: WithdrawalStatus,
    to: WithdrawalStatus,
    adminNote?: string,
    balanceAction?: 'RESTORE' | 'DEDUCT_PENDING',
  ) {
    const txHost = this.prisma as unknown as PrismaClient;
    const result = await txHost.$transaction(async (tx) => {
      const request = await tx.withdrawalRequest.findUnique({ where: { id } });
      if (request == null) throw new NotFoundException('Withdrawal request not found');

      const claimed = await tx.withdrawalRequest.updateMany({
        where: { id, status: from },
        data: {
          status: to,
          ...(adminNote !== undefined ? { adminNote: adminNote.trim() || null } : {}),
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(`Only ${from} withdrawals can be marked ${to}`);
      }

      if (balanceAction != null) {
        const changed = await tx.wallet.updateMany({
          where: {
            shopId: request.shopId,
            pendingBalance: { gte: request.amount },
          },
          data:
            balanceAction === 'RESTORE'
              ? {
                  pendingBalance: { decrement: request.amount },
                  balance: { increment: request.amount },
                }
              : { pendingBalance: { decrement: request.amount } },
        });
        if (changed.count !== 1) {
          throw new ConflictException('Wallet pending balance is insufficient');
        }
      }

      return tx.withdrawalRequest.findUniqueOrThrow({ where: { id } });
    });
    return serializeWithdrawal(result);
  }
}
