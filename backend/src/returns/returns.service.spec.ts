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
    order: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    shop: { findUnique: vi.fn() },
    return: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn(),
      update: vi.fn(),
    },
    returnItem: { create: vi.fn() },
    returnStatusHistory: { create: vi.fn() },
    refund: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    financialTransaction: { create: vi.fn() },
    sellerSettlement: { findUnique: vi.fn() },
    inventory: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    orderStatusHistory: { create: vi.fn() },
    $queryRaw: vi.fn().mockResolvedValue([]),
    $transaction: vi.fn(),
  };
}

function makeWallets() {
  return { debitOrderHold: vi.fn().mockResolvedValue(new Prisma.Decimal(0)) };
}

function makeNotifications() {
  return {
    createOrderNotification: vi
      .fn()
      .mockResolvedValue({ id: 'n1', type: 'ORDER', link: '/returns/ret1' }),
  };
}

function makeUserEvents() {
  return {
    notificationEvent: vi.fn().mockImplementation((notification) => ({
      notificationId: notification.id,
      notificationType: notification.type,
      link: notification.link,
      occurredAt: new Date().toISOString(),
    })),
    publishNotificationCreated: vi.fn(),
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
  let wallets: ReturnType<typeof makeWallets>;
  let notifications: ReturnType<typeof makeNotifications>;
  let userEvents: ReturnType<typeof makeUserEvents>;
  let service: ReturnsService;

  beforeEach(() => {
    prisma = makePrisma();
    wallets = makeWallets();
    notifications = makeNotifications();
    userEvents = makeUserEvents();
    service = new ReturnsService(
      prisma as never,
      wallets as never,
      notifications as never,
      userEvents as never,
    );
    vi.clearAllMocks();
    prisma.$queryRaw.mockResolvedValue([]);
  });

  /** Wire $transaction(fn) to run fn against a tx mock sharing the prisma mocks. */
  function useTxTransaction() {
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => {
      if (typeof fn === 'function') {
        return fn({
          $queryRaw: prisma.$queryRaw,
          order: prisma.order,
          shop: prisma.shop,
          return: prisma.return,
          returnItem: prisma.returnItem,
          returnStatusHistory: prisma.returnStatusHistory,
          orderStatusHistory: prisma.orderStatusHistory,
          refund: prisma.refund,
          financialTransaction: prisma.financialTransaction,
          sellerSettlement: prisma.sellerSettlement,
          inventory: prisma.inventory,
        });
      }
      return prisma;
    });
  }

  // G: Create return on DELIVERED order OK
  it('creates return on DELIVERED order', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'o1', userId: 'u1', shopId: 'shop1', status: 'DELIVERED',
      orderCode: 'ORD-1', shop: { ownerId: 'seller1' },
      deliveredAt: new Date(), updatedAt: new Date(),
      items: [makeOrderItem()],
    });
    prisma.return.findFirst.mockResolvedValue(null); // no active return
    const ret = makeReturn();
    prisma.return.create.mockResolvedValue(ret);
    prisma.return.findUnique.mockResolvedValue(ret);
    useTxTransaction();

    const result = await service.createReturn('u1', {
      orderId: 'o1',
      items: [{ orderItemId: 'oi1', quantity: 1 }],
      reason: 'Defective',
      evidenceUrls: ['https://example.test/evidence.jpg'],
    });
    expect(result.status).toBe('REQUESTED');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.return.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          orderId: 'o1',
          status: 'REQUESTED',
          evidenceUrls: ['https://example.test/evidence.jpg'],
        }),
      }),
    );
    expect(notifications.createOrderNotification).toHaveBeenCalledWith(
      'seller1',
      expect.stringContaining('ORD-1'),
      expect.any(String),
      expect.stringMatching(/^\/seller\/returns\?returnId=/),
      expect.anything(),
    );
    expect(userEvents.publishNotificationCreated).toHaveBeenCalledWith(
      'seller1',
      expect.objectContaining({ notificationId: 'n1' }),
    );
  });

  // H: Reject when order not eligible
  it('rejects return on non-DELIVERED order', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'o1', userId: 'u1', shopId: 'shop1', status: 'SHIPPING',
      updatedAt: new Date(), items: [makeOrderItem()],
    });
    useTxTransaction();
    await expect(
      service.createReturn('u1', { orderId: 'o1', items: [{ orderItemId: 'oi1', quantity: 1 }], reason: 'Test' }),
    ).rejects.toThrow(BadRequestException);
  });

  // I: Reject second active return on same order
  it('rejects second active return on same order', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'o1', userId: 'u1', shopId: 'shop1', status: 'DELIVERED',
      orderCode: 'ORD-1', shop: { ownerId: 'seller1' },
      updatedAt: new Date(), items: [makeOrderItem()],
    });
    prisma.return.findFirst.mockResolvedValue({ id: 'existing-return' }); // active return exists
    useTxTransaction();

    await expect(
      service.createReturn('u1', { orderId: 'o1', items: [{ orderItemId: 'oi1', quantity: 1 }], reason: 'Test' }),
    ).rejects.toThrow(ConflictException);
  });

  // J: Reject return-item quantity > original OrderItem quantity
  it('rejects return item quantity exceeding original order quantity', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'o1', userId: 'u1', shopId: 'shop1', status: 'DELIVERED',
      orderCode: 'ORD-1', shop: { ownerId: 'seller1' },
      updatedAt: new Date(), items: [makeOrderItem({ quantity: 2 })],
    });
    prisma.return.findFirst.mockResolvedValue(null);
    useTxTransaction();

    await expect(
      service.createReturn('u1', { orderId: 'o1', items: [{ orderItemId: 'oi1', quantity: 5 }], reason: 'Test' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects a return quantity exceeding the remaining quantity after prior returns', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'o1', userId: 'u1', shopId: 'shop1', status: 'DELIVERED',
      orderCode: 'ORD-1', shop: { ownerId: 'seller1' },
      deliveredAt: new Date(), updatedAt: new Date(),
      items: [makeOrderItem({ quantity: 2 })],
    });
    prisma.return.findFirst.mockResolvedValue(null);
    prisma.return.findMany.mockResolvedValue([
      { items: [{ orderItemId: 'oi1', quantity: 1 }] },
    ]);
    useTxTransaction();

    await expect(
      service.createReturn('u1', {
        orderId: 'o1',
        items: [{ orderItemId: 'oi1', quantity: 2 }],
        reason: 'Test',
      }),
    ).rejects.toThrow('Số lượng trả hàng vượt quá số lượng còn lại');
    expect(prisma.return.create).not.toHaveBeenCalled();
  });

  // K: State machine valid transition
  it('allows valid return state transitions', async () => {
    const row = makeReturn({ status: 'REQUESTED' });
    prisma.return.findUnique.mockResolvedValue(row);
    prisma.shop.findUnique.mockResolvedValue({ returnAddress: '123 Đường A', returnPhone: '090' });
    prisma.$transaction.mockResolvedValue([{}, {}]);

    // approveTransition uses transition() which does $transaction
    await service.approveReturn('shop1', 'ret1', 's1');
    expect(prisma.$transaction).toHaveBeenCalled();
    // Approval snapshots the shop's return destination for the buyer.
    expect(prisma.return.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ret1' },
        data: expect.objectContaining({
          status: 'APPROVED',
          returnAddressSnapshot: { address: '123 Đường A', phone: '090' },
        }),
      }),
    );
  });

  it('falls back to the shop owner default address when return settings are blank', async () => {
    const row = makeReturn({ status: 'REQUESTED' });
    prisma.return.findUnique.mockResolvedValue(row);
    prisma.shop.findUnique.mockResolvedValue({
      returnAddress: '   ',
      returnPhone: null,
      owner: {
        addresses: [
          {
            streetAddress: 'Số 1 đường Láng',
            ward: 'Láng Thượng',
            district: 'Đống Đa',
            province: 'Hà Nội',
            phoneNumber: '0900000000',
          },
        ],
      },
    });
    prisma.$transaction.mockResolvedValue([{}, {}]);

    await service.approveReturn('shop1', 'ret1', 's1');

    expect(prisma.return.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ret1' },
        data: expect.objectContaining({
          status: 'APPROVED',
          returnAddressSnapshot: {
            address: 'Số 1 đường Láng, Láng Thượng, Đống Đa, Hà Nội',
            phone: '0900000000',
          },
        }),
      }),
    );
  });

  it('rejects approval when the shop has no valid return destination', async () => {
    prisma.return.findUnique.mockResolvedValue(makeReturn({ status: 'REQUESTED' }));
    prisma.shop.findUnique.mockResolvedValue({
      returnAddress: '   ',
      returnPhone: '',
      owner: { addresses: [] },
    });

    await expect(service.approveReturn('shop1', 'ret1', 's1')).rejects.toThrow(BadRequestException);
    expect(prisma.return.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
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
    prisma.shop.findUnique.mockResolvedValue({ ownerId: 'seller1' });
    useTxTransaction();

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

  // ── New return UX flow ──────────────────────────────────────────────

  /** Full return row used by executeReturnRefund inside a transaction. */
  function makeFullReturnRow(status: string) {
    return {
      id: 'ret1',
      userId: 'u1',
      orderId: 'o1',
      shopId: 'shop1',
      reason: 'Defective',
      status,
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
      order: { id: 'o1', userId: 'u1', shopId: 'shop1', paymentId: 'pay1', status: 'DELIVERED' },
    };
  }

  it('buyer submits the return shipment: APPROVED → RETURNING with carrier + tracking', async () => {
    let call = 0;
    prisma.return.findUnique.mockImplementation(async () => {
      call += 1;
      return call === 1 ? makeReturn({ status: 'APPROVED' }) : makeReturn({ status: 'RETURNING' });
    });
    prisma.shop.findUnique.mockResolvedValue({ ownerId: 'seller1' });
    useTxTransaction();

    const result = await service.submitShipment('u1', 'ret1', {
      carrierName: '  GHN  ',
      trackingCode: 'GHN-777',
    });

    expect(result.status).toBe('RETURNING');
    expect(prisma.return.update).toHaveBeenCalledWith({
      where: { id: 'ret1' },
      data: {
        status: 'RETURNING',
        returnCarrierName: 'GHN',
        returnTrackingCode: 'GHN-777',
      },
    });
    expect(prisma.returnStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ returnId: 'ret1', fromStatus: 'APPROVED', toStatus: 'RETURNING' }),
    });
  });

  it('rejects a shipment submission with blank carrier or tracking', async () => {
    prisma.return.findUnique.mockResolvedValue(makeReturn({ status: 'APPROVED' }));

    await expect(
      service.submitShipment('u1', 'ret1', { carrierName: '   ', trackingCode: 'GHN-777' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.return.update).not.toHaveBeenCalled();
  });

  it('rejects a shipment submission from a non-owner', async () => {
    prisma.return.findUnique.mockResolvedValue(makeReturn({ status: 'APPROVED', userId: 'u1' }));

    await expect(
      service.submitShipment('u2', 'ret1', { carrierName: 'GHN', trackingCode: 'GHN-777' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('seller confirm-received runs RETURNING → RETURNED → REFUNDED with escrow debit + restock', async () => {
    // findUnique call order: initial loadReturn, tx status check, tx full load
    // (executeReturnRefund), final loadReturn.
    let call = 0;
    prisma.return.findUnique.mockImplementation(async () => {
      call += 1;
      if (call === 1) return makeReturn({ status: 'RETURNING' });
      if (call === 2) return { status: 'RETURNING' };
      if (call === 3) return makeFullReturnRow('RETURNING');
      return makeReturn({ status: 'REFUNDED' });
    });
    prisma.refund.findUnique.mockResolvedValue(null);
    prisma.sellerSettlement.findUnique.mockResolvedValue({
      grossAmount: new Prisma.Decimal('200000'),
      sellerAmount: new Prisma.Decimal('180000'),
    });
    wallets.debitOrderHold.mockResolvedValue(new Prisma.Decimal('180000'));
    useTxTransaction();

    const result = await service.confirmReceived('shop1', 'ret1', 's1');

    expect(result.status).toBe('REFUNDED');
    // Order row lock taken inside the transaction (tagged template: strings + orderId).
    expect(prisma.$queryRaw).toHaveBeenCalledWith(expect.anything(), 'o1');
    expect(prisma.return.update).toHaveBeenCalledWith({
      where: { id: 'ret1' },
      data: { status: 'RETURNED' },
    });
    expect(prisma.return.update).toHaveBeenCalledWith({
      where: { id: 'ret1' },
      data: { status: 'REFUNDED' },
    });
    // Refund amount = 2 × 100000; seller hold debited proportionally.
    const refundData = prisma.refund.create.mock.calls[0][0].data;
    expect(new Prisma.Decimal(refundData.amount).toString()).toBe('200000');
    expect(new Prisma.Decimal(refundData.holdDebited).toString()).toBe('180000');
    expect(prisma.financialTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: 'REFUND', paymentId: 'pay1', orderId: 'o1' }),
    });
    expect(prisma.inventory.updateMany).toHaveBeenCalledWith({
      where: { productId: 'p1' },
      data: { quantity: { increment: 2 } },
    });
  });

  it('rejects confirm-received from another shop', async () => {
    prisma.return.findUnique.mockResolvedValue(makeReturn({ status: 'RETURNING', shopId: 'shop1' }));

    await expect(service.confirmReceived('shop2', 'ret1', 's2')).rejects.toThrow(ForbiddenException);
  });

  it('rejects confirm-received when the return is not RETURNING', async () => {
    prisma.return.findUnique.mockResolvedValue(makeReturn({ status: 'APPROVED' }));

    await expect(service.confirmReceived('shop1', 'ret1', 's1')).rejects.toThrow(BadRequestException);
  });

  // ── Admin force refund ──────────────────────────────────────────────

  it('force refund creates a synthetic dispute return, debits escrow and cancels the order', async () => {
    const order = {
      id: 'o1',
      userId: 'u1',
      shopId: 'shop1',
      status: 'DELIVERED',
      items: [
        { id: 'oi1', productId: 'p1', quantity: 2, unitPrice: new Prisma.Decimal('100000') },
      ],
    };
    // findUnique call order: initial order load, tx status re-check, tx full
    // return load (executeReturnRefund), final loadReturn.
    prisma.order.findUnique
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce({ status: 'DELIVERED' });
    prisma.return.findFirst.mockResolvedValue(null);
    let call = 0;
    prisma.return.findUnique.mockImplementation(async () => {
      call += 1;
      return call === 1 ? makeFullReturnRow('REQUESTED') : makeReturn({ status: 'REFUNDED' });
    });
    prisma.refund.findUnique.mockResolvedValue(null);
    prisma.sellerSettlement.findUnique.mockResolvedValue({
      grossAmount: new Prisma.Decimal('200000'),
      sellerAmount: new Prisma.Decimal('180000'),
    });
    wallets.debitOrderHold.mockResolvedValue(new Prisma.Decimal('180000'));
    useTxTransaction();

    const result = await service.adminForceRefund('o1', '  Disputed order  ', 'admin1');

    expect(result.status).toBe('REFUNDED');
    expect(prisma.return.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: expect.any(String),
        orderId: 'o1',
        shopId: 'shop1',
        userId: 'u1',
        reason: 'FORCE_REFUND: Disputed order',
        status: 'REQUESTED',
      }),
    });
    expect(prisma.returnItem.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ orderItemId: 'oi1', quantity: 2 }),
    });
    const refundData = prisma.refund.create.mock.calls[0][0].data;
    expect(new Prisma.Decimal(refundData.amount).toString()).toBe('200000');
    expect(new Prisma.Decimal(refundData.holdDebited).toString()).toBe('180000');
    expect(prisma.inventory.updateMany).toHaveBeenCalledWith({
      where: { productId: 'p1' },
      data: { quantity: { increment: 2 } },
    });
    expect(prisma.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', status: 'DELIVERED' },
      data: { status: 'CANCELLED' },
    });
    expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ orderId: 'o1', fromStatus: 'DELIVERED', toStatus: 'CANCELLED' }),
    });
  });

  it('force refund is idempotent: returns the existing dispute return', async () => {
    prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: 'DELIVERED', items: [] });
    prisma.return.findFirst.mockResolvedValue({ id: 'ret-force', reason: 'FORCE_REFUND: earlier' });
    prisma.return.findUnique.mockResolvedValue(makeReturn({ id: 'ret-force', status: 'REFUNDED' }));

    const result = await service.adminForceRefund('o1', 'again', 'admin1');

    expect(result.id).toBe('ret-force');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.refund.create).not.toHaveBeenCalled();
  });

  it('force refund stays idempotent after the order was cancelled by the first call', async () => {
    // The first force refund leaves the order CANCELLED; a repeat call must
    // return the synthetic return instead of failing as "already cancelled".
    prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: 'CANCELLED', items: [] });
    prisma.return.findFirst.mockResolvedValue({ id: 'ret-force', reason: 'FORCE_REFUND: first' });
    prisma.return.findUnique.mockResolvedValue(makeReturn({ id: 'ret-force', status: 'REFUNDED' }));

    const result = await service.adminForceRefund('o1', 'again', 'admin1');

    expect(result.id).toBe('ret-force');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('force refund rejects a cancelled order with no dispute return (nothing to refund)', async () => {
    prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: 'CANCELLED', items: [] });
    prisma.return.findFirst.mockResolvedValue(null);

    await expect(service.adminForceRefund('o1', 'dispute', 'admin1')).rejects.toThrow(
      'already cancelled',
    );
  });

  it('force refund rejects completed orders (escrow already released)', async () => {
    prisma.order.findUnique.mockResolvedValue({ id: 'o1', status: 'COMPLETED', items: [] });
    prisma.return.findFirst.mockResolvedValue(null);

    await expect(service.adminForceRefund('o1', 'dispute', 'admin1')).rejects.toThrow(
      'escrow has been released',
    );
  });

  it('force refund rejects a blank reason', async () => {
    await expect(service.adminForceRefund('o1', '   ', 'admin1')).rejects.toThrow(BadRequestException);
    expect(prisma.order.findUnique).not.toHaveBeenCalled();
  });

  it('force refund converges on the winner when a concurrent request holds the lock', async () => {
    // Both requests pass the optimistic checks, but after the row lock the
    // second request finds the first one's committed dispute return.
    const order = { id: 'o1', userId: 'u1', shopId: 'shop1', status: 'DELIVERED', items: [] };
    prisma.order.findUnique
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce({ status: 'DELIVERED' });
    // Optimistic checks see nothing; the in-lock re-check finds the winner.
    prisma.return.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'ret-winner' });
    let call = 0;
    prisma.return.findUnique.mockImplementation(async () => {
      call += 1;
      return call === 1 ? makeReturn({ id: 'ret-winner', status: 'REFUNDED' }) : makeReturn({ id: 'ret-winner', status: 'REFUNDED' });
    });
    useTxTransaction();

    const result = await service.adminForceRefund('o1', 'dispute', 'admin1');

    expect(result.id).toBe('ret-winner');
    expect(prisma.return.create).not.toHaveBeenCalled();
    expect(prisma.refund.create).not.toHaveBeenCalled();
  });

  it('force refund defers to an ordinary return created while waiting for the lock', async () => {
    const order = { id: 'o1', userId: 'u1', shopId: 'shop1', status: 'DELIVERED', items: [] };
    prisma.order.findUnique
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce({ status: 'DELIVERED' });
    // Optimistic checks see nothing; inside the lock the force-marker re-check
    // stays empty and the active-return re-check finds a buyer return created
    // between the optimistic read and the lock acquisition.
    prisma.return.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'ret-buyer', status: 'REQUESTED' });
    useTxTransaction();

    await expect(service.adminForceRefund('o1', 'dispute', 'admin1')).rejects.toThrow(
      'resolve it through the return flow',
    );
    expect(prisma.return.create).not.toHaveBeenCalled();
  });
});
