import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EFFECTIVE_RETURN_STATUSES } from '../returns/return-policy.js';
import { OrdersService } from './orders.service.js';

function makeSnapshot() {
  return {
    items: [
      {
        productId: 'p1',
        name: 'Product 1',
        quantity: 2,
        unitPrice: '100000.00',
        lineTotal: '200000.00',
        shopId: 'shop1',
      },
      {
        productId: 'p2',
        name: 'Product 2',
        quantity: 1,
        unitPrice: '50000.00',
        lineTotal: '50000.00',
        shopId: 'shop2',
      },
    ],
    shops: [
      { shopId: 'shop1', shopName: 'Shop 1', subtotal: '200000.00', itemIds: ['p1'] },
      { shopId: 'shop2', shopName: 'Shop 2', subtotal: '50000.00', itemIds: ['p2'] },
    ],
    total: '250000.00',
  };
}

function makePayment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pay1',
    userId: 'u1',
    amount: new Prisma.Decimal('250000.00'),
    status: 'SUCCESS',
    paymentMethod: 'VNPAY',
    vnpTxnRef: 'txnref1',
    vnpAmount: 250000,
    itemsSnapshot: makeSnapshot(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    orderCode: 'ORD-ABC-1234',
    userId: 'u1',
    shopId: 'shop1',
    paymentId: 'pay1',
    checkoutGroupId: 'pay1',
    status: 'PREPARING',
    subtotal: new Prisma.Decimal('200000.00'),
    totalAmount: new Prisma.Decimal('200000.00'),
    shippingAddressSnapshot: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    items: [],
    statusHistory: [],
    shop: { id: 'shop1', name: 'Shop 1', slug: 'shop-1' },
    user: { id: 'u1', fullName: 'User 1', email: 'u1@test.com' },
    ...overrides,
  };
}

function makeTx() {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    payment: { findUnique: vi.fn() },
    order: {
      create: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    return: { count: vi.fn().mockResolvedValue(0) },
    orderItem: { create: vi.fn() },
    orderStatusHistory: { create: vi.fn(), findFirst: vi.fn() },
    inventory: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    cart: { findUnique: vi.fn() },
    cartItem: { deleteMany: vi.fn() },
    platformFee: { create: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
    sellerSettlement: {
      create: vi.fn().mockResolvedValue({ sellerAmount: new Prisma.Decimal('190000.00') }),
      findUnique: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      upsert: vi.fn(),
    },
    financialTransaction: {
      create: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(0),
    },
    shop: { findUnique: vi.fn().mockResolvedValue({ ownerId: 'seller1' }) },
  };
}

function makePrisma() {
  return {
    payment: { findUnique: vi.fn() },
    order: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      count: vi.fn(),
    },
    orderItem: { create: vi.fn() },
    orderStatusHistory: { create: vi.fn(), findFirst: vi.fn() },
    platformFee: { create: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
    sellerSettlement: { create: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
    financialTransaction: {
      create: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(0),
    },
    $transaction: vi.fn(),
  };
}

function makeFinanceService() {
  return {
    financialTxnsForShop: vi.fn().mockResolvedValue(undefined),
    ensureFinanceForExistingOrder: vi.fn().mockResolvedValue(undefined),
  };
}

function makeWalletsService() {
  return {
    creditOrderSettlement: vi.fn().mockResolvedValue(true),
    releaseOrderHold: vi.fn().mockResolvedValue(new Prisma.Decimal('190000.00')),
  };
}

function makeFeeService() {
  return { feeRate: vi.fn().mockReturnValue(new Prisma.Decimal('0.05')) };
}

function makeShippingService() {
  return { calc: vi.fn().mockReturnValue({ shippingFee: 30000, shippingDiscountAmount: 0, customerShippingPaid: 30000, shippingSubsidy: 0 }) };
}

function makeNotificationsService() {
  return {
    createOrderNotification: vi.fn().mockResolvedValue({
      id: 'notification1',
      type: 'ORDER',
      link: '/orders/o1',
      createdAt: new Date(),
    }),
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
    orderEvent: vi.fn().mockImplementation((orderId, status, occurredAt) => ({
      orderId,
      status,
      occurredAt: occurredAt.toISOString(),
    })),
    publishNotificationCreated: vi.fn(),
    publishOrderUpdated: vi.fn(),
  };
}

describe('OrdersService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: OrdersService;
  let financeService: ReturnType<typeof makeFinanceService>;
  let feeService: ReturnType<typeof makeFeeService>;
  let shippingService: ReturnType<typeof makeShippingService>;
  let walletsService: ReturnType<typeof makeWalletsService>;
  let notificationsService: ReturnType<typeof makeNotificationsService>;
  let userEvents: ReturnType<typeof makeUserEvents>;

  beforeEach(() => {
    prisma = makePrisma();
    financeService = makeFinanceService();
    feeService = makeFeeService();
    shippingService = makeShippingService();
    walletsService = makeWalletsService();
    notificationsService = makeNotificationsService();
    userEvents = makeUserEvents();
    service = new OrdersService(
      prisma as never,
      financeService as never,
      feeService as never,
      shippingService as never,
      walletsService as never,
      notificationsService as never,
      userEvents as never,
    );
    vi.clearAllMocks();
    walletsService.creditOrderSettlement.mockResolvedValue(true);
    walletsService.releaseOrderHold.mockResolvedValue(new Prisma.Decimal('190000.00'));
  });

  it('creates multi-shop orders from payment snapshot', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.order.findMany.mockResolvedValue([]); // idempotent check: no existing orders

    const tx = makeTx();
    tx.order.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...makeOrder({ id: data.id, shopId: data.shopId }),
      ...data,
    }));
    tx.inventory.updateMany.mockResolvedValue({ count: 1 });
    tx.cart.findUnique.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    const orders = await service.createOrdersFromPayment('pay1');
    expect(orders).toHaveLength(2);
    expect(tx.order.create).toHaveBeenCalledTimes(2);
    expect(tx.orderItem.create).toHaveBeenCalledTimes(2);
    expect(tx.orderStatusHistory.create).toHaveBeenCalledTimes(2);
    expect(tx.inventory.updateMany).toHaveBeenCalledTimes(2);
    expect(financeService.financialTxnsForShop).toHaveBeenCalledTimes(2);
    expect(notificationsService.createOrderNotification).toHaveBeenCalledTimes(4);
    expect(notificationsService.createOrderNotification).toHaveBeenCalledWith(
      'u1',
      expect.stringContaining('Đã thanh toán ORD-'),
      expect.any(String),
      expect.stringMatching(/^\/orders\//),
      tx,
    );
    expect(notificationsService.createOrderNotification).toHaveBeenCalledWith(
      'seller1',
      expect.stringContaining('Đơn hàng mới ORD-'),
      expect.any(String),
      expect.stringMatching(/^\/seller\/orders\?orderId=/),
      tx,
    );
  });

  it('joins a caller-provided transaction client without opening a nested transaction', async () => {
    const tx = makeTx();
    // Reads also go through the caller's tx client (sees its uncommitted writes).
    tx.payment.findUnique.mockResolvedValue(makePayment());
    tx.order.findMany.mockResolvedValue([]);
    tx.order.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...makeOrder({ id: data.id, shopId: data.shopId }),
      ...data,
    }));
    tx.inventory.updateMany.mockResolvedValue({ count: 1 });
    tx.cart.findUnique.mockResolvedValue(null);

    // Phase F5: the VNPAY callback passes its own tx client — no $transaction here.
    const orders = await service.createOrdersFromPayment('pay1', tx as never);
    expect(orders).toHaveLength(2);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.order.create).toHaveBeenCalledTimes(2);
    expect(tx.inventory.updateMany).toHaveBeenCalledTimes(2);
  });

  it('is idempotent — returns existing orders on second call without duplicate finance', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.order.findMany.mockResolvedValue([
      makeOrder({ id: 'existing-o1', shopId: 'shop1' }),
      makeOrder({ id: 'existing-o2', shopId: 'shop2' }),
    ]);

    const tx = makeTx();
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    const orders = await service.createOrdersFromPayment('pay1');
    expect(orders).toHaveLength(2);
    expect(prisma.order.create ?? tx.order.create).not.toHaveBeenCalled();
    expect(financeService.ensureFinanceForExistingOrder).toHaveBeenCalledTimes(2);
  });

  it('repairs missing finance when orders exist but finance is incomplete', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.order.findMany.mockResolvedValue([
      makeOrder({ id: 'existing-o1', shopId: 'shop1' }),
      makeOrder({ id: 'existing-o2', shopId: 'shop2' }),
    ]);

    financeService.ensureFinanceForExistingOrder.mockResolvedValue(undefined);
    const tx = makeTx();
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    const orders = await service.createOrdersFromPayment('pay1');
    expect(orders).toHaveLength(2);
    expect(financeService.ensureFinanceForExistingOrder).toHaveBeenCalledTimes(2);
  });

  it('does not duplicate PlatformFee or SellerSettlement on repeated payment success', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.order.findMany.mockResolvedValue([
      makeOrder({ id: 'existing-o1', shopId: 'shop1' }),
      makeOrder({ id: 'existing-o2', shopId: 'shop2' }),
    ]);

    const tx = makeTx();
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    const orders = await service.createOrdersFromPayment('pay1');
    expect(orders).toHaveLength(2);
    expect(tx.platformFee.upsert).not.toHaveBeenCalled();
    expect(tx.sellerSettlement.upsert).not.toHaveBeenCalled();
    expect(financeService.ensureFinanceForExistingOrder).toHaveBeenCalledTimes(2);
  });

  it('throws for non-SUCCESS payment', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment({ status: 'PENDING' }));
    await expect(service.createOrdersFromPayment('pay1')).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('throws 404 for unknown payment', async () => {
    prisma.payment.findUnique.mockResolvedValue(null);
    await expect(service.createOrdersFromPayment('pay1')).rejects.toThrow(NotFoundException);
  });

  it('throws when inventory is insufficient', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.order.findMany.mockResolvedValue([]);

    const tx = makeTx();
    tx.order.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...makeOrder({ id: data.id, shopId: data.shopId }),
      ...data,
    }));
    tx.inventory.updateMany.mockResolvedValue({ count: 0 }); // insufficient/missing stock
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await expect(service.createOrdersFromPayment('pay1')).rejects.toThrow(ConflictException);
  });

  it('returns own order via getMyOrder', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ userId: 'u1' }));
    const order = await service.getMyOrder('u1', 'o1');
    expect(order.id).toBe('o1');
  });

  it('404s getMyOrder for other user', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ userId: 'u1' }));
    await expect(service.getMyOrder('u2', 'o1')).rejects.toThrow(NotFoundException);
  });

  it('lists own orders', async () => {
    prisma.order.findMany.mockResolvedValue([makeOrder()]);
    prisma.order.count.mockResolvedValue(1);
    const result = await service.listMyOrders('u1');
    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });

  it('cancels PREPARING order', async () => {
    // First call: PREPARING (for validation), subsequent: CANCELLED (after update)
    prisma.order.findUnique
      .mockResolvedValueOnce(makeOrder({ status: 'PREPARING' }))
      .mockResolvedValue(makeOrder({ status: 'CANCELLED' }));
    prisma.$transaction.mockResolvedValue([{ status: 'CANCELLED' }, {}]);
    const result = await service.cancelMyOrder('u1', 'o1');
    expect(result.status).toBe('CANCELLED');
  });

  it('rejects cancelling non-PREPARING order', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'SHIPPING' }));
    await expect(service.cancelMyOrder('u1', 'o1')).rejects.toThrow(BadRequestException);
  });

  it('returns seller order for own shop', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ shopId: 'shop1' }));
    const order = await service.getSellerOrder('s1', 'shop1', 'o1');
    expect(order.id).toBe('o1');
  });

  it('includes full payment metadata and NOT_CREDITED escrow state in seller order detail', async () => {
    const paymentCreatedAt = new Date('2026-11-11T00:00:00.000Z');
    prisma.order.findUnique.mockResolvedValue(
      makeOrder({
        shopId: 'shop1',
        payment: {
          id: 'pay1',
          status: 'PENDING',
          paymentMethod: 'VNPAY',
          amount: new Prisma.Decimal('130000.00'),
          createdAt: paymentCreatedAt,
        },
      }),
    );

    const order = await service.getSellerOrder('s1', 'shop1', 'o1');

    expect(order.payment).toEqual({
      paymentMethod: 'VNPAY',
      id: 'pay1',
      status: 'PENDING',
      amount: '130000.00',
      createdAt: paymentCreatedAt,
    });
    expect(order.escrowStatus).toBe('NOT_CREDITED');
    expect(prisma.order.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          payment: {
            select: { id: true, status: true, paymentMethod: true, amount: true, createdAt: true },
          },
        }),
      }),
    );
  });

  it('maps the per-order settlement marker to HELD and LEGACY_CREDITED', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ shopId: 'shop1' }));
    prisma.financialTransaction.findFirst
      .mockResolvedValueOnce({ reference: 'WALLET_HOLD:o1' })
      .mockResolvedValueOnce({ reference: 'WALLET_CREDIT:o1' });

    const held = await service.getSellerOrder('s1', 'shop1', 'o1');
    const legacy = await service.getSellerOrder('s1', 'shop1', 'o1');

    expect(held.escrowStatus).toBe('HELD');
    expect(legacy.escrowStatus).toBe('LEGACY_CREDITED');
    expect(prisma.financialTransaction.findFirst).toHaveBeenCalledWith({
      where: { orderId: 'o1', type: 'SELLER_SETTLEMENT' },
      select: { reference: true },
    });
  });

  it('includes payment metadata in the seller order list', async () => {
    const paymentCreatedAt = new Date('2026-11-11T00:00:00.000Z');
    prisma.order.findMany.mockResolvedValue([
      makeOrder({
        shopId: 'shop1',
        payment: {
          id: 'pay1',
          status: 'SUCCESS',
          paymentMethod: 'VNPAY',
          amount: new Prisma.Decimal('130000.00'),
          createdAt: paymentCreatedAt,
        },
      }),
    ]);
    prisma.order.count.mockResolvedValue(1);

    const result = await service.listSellerOrders('s1', 'shop1', {});

    expect(result.data[0].payment).toEqual({
      id: 'pay1',
      status: 'SUCCESS',
      paymentMethod: 'VNPAY',
      amount: '130000.00',
      createdAt: paymentCreatedAt,
    });
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          payment: {
            select: { id: true, status: true, paymentMethod: true, amount: true, createdAt: true },
          },
        }),
      }),
    );
  });

  it('403s seller order for other shop', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ shopId: 'shop1' }));
    await expect(service.getSellerOrder('s2', 'shop2', 'o1')).rejects.toThrow(ForbiddenException);
  });

  describe('devResyncOrderEscrow', () => {
    function makeResyncTx() {
      const tx = makeTx();
      tx.order.findUnique.mockResolvedValue({
        id: 'o1',
        shopId: 'shop1',
        status: 'PREPARING',
        paymentId: 'pay1',
      });
      tx.payment.findUnique.mockResolvedValue(makePayment());
      tx.sellerSettlement.findUnique.mockResolvedValue({
        sellerAmount: new Prisma.Decimal('190000.00'),
      });
      return tx;
    }

    function arrangeResync(tx: ReturnType<typeof makeResyncTx>) {
      prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));
      prisma.order.findUnique.mockResolvedValue(makeOrder({ shopId: 'shop1' }));
      prisma.financialTransaction.findFirst.mockResolvedValue({ reference: 'WALLET_HOLD:o1' });
    }

    it('repairs finance and credits escrow for a waiting order with a SUCCESS payment', async () => {
      const tx = makeResyncTx();
      arrangeResync(tx);

      const result = await service.devResyncOrderEscrow('shop1', 'o1');

      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(financeService.ensureFinanceForExistingOrder).toHaveBeenCalledTimes(1);
      expect(walletsService.creditOrderSettlement).toHaveBeenCalledWith(
        'pay1',
        'o1',
        'shop1',
        new Prisma.Decimal('190000.00'),
        tx,
      );
      expect(result.escrowStatus).toBe('HELD');
      expect(result.escrowCreditedNow).toBe(true);
    });

    it('stays idempotent when the hold was already claimed', async () => {
      const tx = makeResyncTx();
      arrangeResync(tx);
      walletsService.creditOrderSettlement.mockResolvedValue(false);

      const result = await service.devResyncOrderEscrow('shop1', 'o1');

      expect(result.escrowStatus).toBe('HELD');
      expect(result.escrowCreditedNow).toBe(false);
      expect(walletsService.creditOrderSettlement).toHaveBeenCalledTimes(1);
    });

    it('reports a legacy pre-escrow order as LEGACY_CREDITED without crediting again', async () => {
      const tx = makeResyncTx();
      arrangeResync(tx);
      walletsService.creditOrderSettlement.mockResolvedValue(false);
      prisma.financialTransaction.findFirst.mockResolvedValue({ reference: 'WALLET_CREDIT:o1' });

      const result = await service.devResyncOrderEscrow('shop1', 'o1');

      expect(result.escrowStatus).toBe('LEGACY_CREDITED');
      expect(result.escrowCreditedNow).toBe(false);
      // Legacy funds already sit in the withdrawable balance — no hold credit.
      expect(walletsService.creditOrderSettlement).toHaveBeenCalledTimes(1);
    });

    it('rejects a non-PREPARING order', async () => {
      const tx = makeResyncTx();
      tx.order.findUnique.mockResolvedValue({
        id: 'o1', shopId: 'shop1', status: 'PACKED', paymentId: 'pay1',
      });
      arrangeResync(tx);

      await expect(service.devResyncOrderEscrow('shop1', 'o1')).rejects.toThrow(BadRequestException);
      expect(walletsService.creditOrderSettlement).not.toHaveBeenCalled();
    });

    it('rejects when the payment is not SUCCESS', async () => {
      const tx = makeResyncTx();
      tx.payment.findUnique.mockResolvedValue(makePayment({ status: 'PENDING' }));
      arrangeResync(tx);

      await expect(service.devResyncOrderEscrow('shop1', 'o1')).rejects.toThrow(BadRequestException);
      expect(walletsService.creditOrderSettlement).not.toHaveBeenCalled();
    });

    it('rejects another shop order', async () => {
      const tx = makeResyncTx();
      tx.order.findUnique.mockResolvedValue({
        id: 'o1', shopId: 'shop2', status: 'PREPARING', paymentId: 'pay1',
      });
      arrangeResync(tx);

      await expect(service.devResyncOrderEscrow('shop1', 'o1')).rejects.toThrow(ForbiddenException);
      expect(walletsService.creditOrderSettlement).not.toHaveBeenCalled();
    });

    it('also works in production (thesis demo runs production builds)', async () => {
      const tx = makeResyncTx();
      arrangeResync(tx);
      const original = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const result = await service.devResyncOrderEscrow('shop1', 'o1');
        expect(result.escrowStatus).toBe('HELD');
        expect(result.escrowCreditedNow).toBe(true);
        expect(walletsService.creditOrderSettlement).toHaveBeenCalledTimes(1);
      } finally {
        process.env.NODE_ENV = original;
      }
    });

    it('aborts when the settlement cannot be reconstructed', async () => {
      const tx = makeResyncTx();
      tx.sellerSettlement.findUnique.mockResolvedValue(null);
      arrangeResync(tx);

      await expect(service.devResyncOrderEscrow('shop1', 'o1')).rejects.toThrow(ConflictException);
      expect(walletsService.creditOrderSettlement).not.toHaveBeenCalled();
    });
  });

  it('advances seller order with valid transition', async () => {
    prisma.order.findUnique
      .mockResolvedValueOnce(makeOrder({ status: 'PACKED' }))
      .mockResolvedValueOnce(makeOrder({ status: 'SHIPPING' }))
      .mockResolvedValue(makeOrder({ status: 'SHIPPING' }));
    prisma.$transaction.mockResolvedValue([{ status: 'SHIPPING' }, {}]);
    const result = await service.updateSellerOrderStatus('s1', 'shop1', 'o1', 'SHIPPING', {
      carrierName: 'GHTK',
      trackingCode: 'GHTK-001',
    });
    expect(result.status).toBe('SHIPPING');
  });

  it('rejects a SHIPPING transition without carrier and tracking data', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'PACKED', shopId: 'shop1' }));

    await expect(
      service.updateSellerOrderStatus('s1', 'shop1', 'o1', 'SHIPPING'),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects invalid seller status transition', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'PREPARING' }));
    await expect(
      service.updateSellerOrderStatus('s1', 'shop1', 'o1', 'DELIVERED'),
    ).rejects.toThrow(BadRequestException);
  });

  it('lists admin orders', async () => {
    prisma.order.findMany.mockResolvedValue([makeOrder()]);
    prisma.order.count.mockResolvedValue(1);
    const result = await service.listAdminOrders();
    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });

  it('persists carrier, tracking code and ETA when the seller ships', async () => {
    prisma.order.findUnique
      .mockResolvedValueOnce(makeOrder({ id: 'o1', status: 'PACKED', shopId: 'shop1' }))
      .mockResolvedValue(makeOrder({ id: 'o1', status: 'SHIPPING', shopId: 'shop1' }));

    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue(makeOrder({ status: 'PACKED' }));
    tx.order.updateMany.mockResolvedValue({ count: 1 });
    tx.orderStatusHistory.findFirst.mockResolvedValue({
      createdAt: new Date('2026-11-30T08:00:00.000Z'),
    });
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    const result = await service.updateSellerOrderStatus(
      's1',
      'shop1',
      'o1',
      'SHIPPING',
      { carrierName: 'GHTK', trackingCode: 'GHTK123', estimatedDelivery: '2099-12-01' },
    );

    expect(result.status).toBe('SHIPPING');
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', status: 'PACKED' },
      data: {
        status: 'SHIPPING',
        carrierName: 'GHTK',
        trackingCode: 'GHTK123',
        estimatedDelivery: new Date(2099, 11, 1, 23, 59, 59, 999),
      },
    });
    expect(notificationsService.createOrderNotification).toHaveBeenCalledWith(
      'u1',
      expect.stringContaining('ORD-ABC-1234'),
      expect.any(String),
      '/orders/o1',
      tx,
    );
  });

  it('does not write a status notification when the compare-and-set loses the race', async () => {
    prisma.order.findUnique
      .mockResolvedValueOnce(makeOrder({ id: 'o1', status: 'PACKED', shopId: 'shop1' }))
      .mockResolvedValue(makeOrder({ id: 'o1', status: 'PACKED', shopId: 'shop1' }));

    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue(makeOrder({ status: 'PACKED' }));
    tx.order.updateMany.mockResolvedValue({ count: 0 });
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await expect(
      service.updateSellerOrderStatus('s1', 'shop1', 'o1', 'SHIPPING', {
        carrierName: 'GHTK',
        trackingCode: 'GHTK123',
      }),
    ).rejects.toThrow('changed concurrently');
    expect(notificationsService.createOrderNotification).not.toHaveBeenCalled();
  });

  it('rejects partial tracking data for a SHIPPING transition', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'PACKED', shopId: 'shop1' }));

    await expect(
      service.updateSellerOrderStatus('s1', 'shop1', 'o1', 'SHIPPING', {
        carrierName: 'GHTK',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws a conflict when a concurrent status change wins the race', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ id: 'o1', status: 'PACKED', shopId: 'shop1' }));

    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue(makeOrder({ status: 'PACKED' }));
    // Someone else already moved the order — the compare-and-set matches nothing.
    tx.order.updateMany.mockResolvedValue({ count: 0 });
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await expect(
      service.updateSellerOrderStatus('s1', 'shop1', 'o1', 'SHIPPING', {
        carrierName: 'GHTK',
        trackingCode: 'GHTK-001',
      }),
    ).rejects.toThrow(ConflictException);
    expect(tx.orderStatusHistory.create).not.toHaveBeenCalled();
  });

  it('updates tracking for a SHIPPING order via the tracking endpoint', async () => {
    prisma.order.findUnique
      .mockResolvedValueOnce(makeOrder({ id: 'o1', status: 'SHIPPING', shopId: 'shop1' }))
      .mockResolvedValue(makeOrder({ id: 'o1', status: 'SHIPPING', shopId: 'shop1' }));
    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue({ shopId: 'shop1', status: 'SHIPPING' });
    tx.orderStatusHistory.findFirst.mockResolvedValue({
      createdAt: new Date('2026-11-30T08:00:00.000Z'),
    });
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    const result = await service.updateSellerOrderTracking('s1', 'shop1', 'o1', {
      carrierName: 'GHN',
      trackingCode: 'GHN-777',
      estimatedDelivery: '2099-12-05',
    });

    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', shopId: 'shop1', status: { in: ['SHIPPING', 'ARRIVED', 'DELIVERED'] } },
      data: {
        carrierName: 'GHN',
        trackingCode: 'GHN-777',
        estimatedDelivery: new Date(2099, 11, 5, 23, 59, 59, 999),
      },
    });
    expect(result.id).toBe('o1');
  });

  it('rejects tracking updates for a non-shipped order', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'PREPARING', shopId: 'shop1' }));
    await expect(
      service.updateSellerOrderTracking('s1', 'shop1', 'o1', {
        carrierName: 'GHN',
        trackingCode: 'GHN-777',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects tracking updates from a different shop', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'SHIPPING', shopId: 'shop2' }));
    await expect(
      service.updateSellerOrderTracking('s1', 'shop1', 'o1', {
        carrierName: 'GHN',
        trackingCode: 'GHN-777',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects tracking updates with an invalid estimated delivery date', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'SHIPPING', shopId: 'shop1' }));
    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue({ shopId: 'shop1', status: 'SHIPPING' });
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await expect(
      service.updateSellerOrderTracking('s1', 'shop1', 'o1', {
        carrierName: 'GHN',
        trackingCode: 'GHN-777',
        estimatedDelivery: 'not-a-date',
      }),
    ).rejects.toThrow('Ngày giao dự kiến không hợp lệ.');
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a past ETA before mutating tracking', async () => {
    prisma.order.findUnique.mockResolvedValue(
      makeOrder({ status: 'SHIPPING', shopId: 'shop1' }),
    );
    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue({ shopId: 'shop1', status: 'SHIPPING' });
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await expect(
      service.updateSellerOrderTracking('s1', 'shop1', 'o1', {
        carrierName: 'GHN',
        trackingCode: 'GHN-777',
        estimatedDelivery: '2000-01-01',
      }),
    ).rejects.toThrow('Ngày giao dự kiến không được ở trong quá khứ.');
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('rejects an ETA before the PACKED history timestamp', async () => {
    prisma.order.findUnique.mockResolvedValue(
      makeOrder({ status: 'SHIPPING', shopId: 'shop1' }),
    );
    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue({ shopId: 'shop1', status: 'SHIPPING' });
    tx.orderStatusHistory.findFirst.mockResolvedValue({
      createdAt: new Date('2099-12-06T00:00:00.000Z'),
    });
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await expect(
      service.updateSellerOrderTracking('s1', 'shop1', 'o1', {
        carrierName: 'GHN',
        trackingCode: 'GHN-777',
        estimatedDelivery: '2099-12-05',
      }),
    ).rejects.toThrow(
      'Ngày giao dự kiến phải bằng hoặc sau thời điểm đơn hàng được đóng gói.',
    );
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('rejects an ETA when legacy order has no PACKED history', async () => {
    prisma.order.findUnique.mockResolvedValue(
      makeOrder({ status: 'SHIPPING', shopId: 'shop1' }),
    );
    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue({ shopId: 'shop1', status: 'SHIPPING' });
    tx.orderStatusHistory.findFirst.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await expect(
      service.updateSellerOrderTracking('s1', 'shop1', 'o1', {
        carrierName: 'GHN',
        trackingCode: 'GHN-777',
        estimatedDelivery: '2099-12-05',
      }),
    ).rejects.toThrow('Không tìm thấy thời điểm đơn hàng được đóng gói.');
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('serializes carrier, tracking code and estimated delivery', async () => {
    const estimatedDelivery = new Date('2026-12-05');
    prisma.order.findUnique.mockResolvedValue(
      makeOrder({
        carrierName: 'GHN',
        trackingCode: 'GHN-777',
        estimatedDelivery,
      }),
    );

    const result = await service.getMyOrder('u1', 'o1');

    expect(result).toEqual(
      expect.objectContaining({
        carrierName: 'GHN',
        trackingCode: 'GHN-777',
        estimatedDelivery,
      }),
    );
  });

  it('stores the payment shipping address snapshot into the created order', async () => {
    const snapshot = makeSnapshot() as Record<string, unknown>;
    snapshot.shippingAddress = {
      addressId: 'addr1',
      receiverName: 'Nguyễn Văn A',
      phoneNumber: '0900000000',
      province: 'Hà Nội',
      district: 'Cầu Giấy',
      ward: 'Dịch Vọng',
      streetAddress: 'Số 1 đường Láng',
    };
    prisma.payment.findUnique.mockResolvedValue(makePayment({ itemsSnapshot: snapshot }));
    prisma.order.findMany.mockResolvedValue([]);

    const tx = makeTx();
    tx.order.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...makeOrder({ id: data.id, shopId: data.shopId }),
      ...data,
    }));
    tx.inventory.updateMany.mockResolvedValue({ count: 1 });
    tx.cart.findUnique.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await service.createOrdersFromPayment('pay1');

    expect(tx.order.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        shippingAddressSnapshot: expect.objectContaining({ addressId: 'addr1' }),
      }),
    });
  });

  it('completes a delivered order atomically and releases its seller escrow', async () => {
    const deliveredAt = new Date('2026-11-01T00:00:00.000Z');
    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue({
      id: 'o1',
      status: 'DELIVERED',
      deliveredAt,
      updatedAt: deliveredAt,
      paymentId: 'pay1',
      shopId: 'shop1',
    });
    tx.sellerSettlement.findUnique.mockResolvedValue({ sellerAmount: new Prisma.Decimal('190000.00') });
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));
    prisma.order.findUnique.mockResolvedValue(
      makeOrder({ status: 'COMPLETED', deliveredAt, completedAt: new Date('2026-11-04T00:00:00.000Z') }),
    );

    const result = await service.completeOrder('o1', 'u1');

    expect(result.status).toBe('COMPLETED');
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.return.count).toHaveBeenCalledWith({
      where: { orderId: 'o1', status: { in: [...EFFECTIVE_RETURN_STATUSES] } },
    });
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', status: 'DELIVERED' },
      data: { status: 'COMPLETED', completedAt: expect.any(Date) },
    });
    expect(walletsService.releaseOrderHold).toHaveBeenCalledWith(
      'pay1',
      'o1',
      'shop1',
      new Prisma.Decimal('190000.00'),
      tx,
    );
    expect(tx.sellerSettlement.updateMany).toHaveBeenCalledWith({
      where: { orderId: 'o1', status: { in: ['PENDING', 'READY'] } },
      data: { status: 'SETTLED' },
    });
    expect(tx.orderStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId: 'o1',
        fromStatus: 'DELIVERED',
        toStatus: 'COMPLETED',
        changedByUserId: 'u1',
      }),
    });
  });

  it('blocks completion while an active return exists without moving escrow', async () => {
    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue({
      id: 'o1',
      status: 'DELIVERED',
      deliveredAt: new Date(),
      updatedAt: new Date(),
      paymentId: 'pay1',
      shopId: 'shop1',
    });
    tx.return.count.mockResolvedValue(1);
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await expect(service.completeOrder('o1', 'SYSTEM_AUTO_COMPLETE')).rejects.toThrow(
      'Không thể hoàn tất đơn khi có yêu cầu trả hàng còn hiệu lực.',
    );
    expect(tx.order.updateMany).not.toHaveBeenCalled();
    expect(walletsService.releaseOrderHold).not.toHaveBeenCalled();
    expect(tx.orderStatusHistory.create).not.toHaveBeenCalled();
  });

  it('rejects a concurrent completion when the delivered compare-and-set loses', async () => {
    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue({
      id: 'o1',
      status: 'DELIVERED',
      deliveredAt: new Date(),
      updatedAt: new Date(),
      paymentId: 'pay1',
      shopId: 'shop1',
    });
    tx.order.updateMany.mockResolvedValue({ count: 0 });
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await expect(service.completeOrder('o1', 'u1')).rejects.toThrow(
      'Order status changed concurrently',
    );
    expect(walletsService.releaseOrderHold).not.toHaveBeenCalled();
    expect(tx.sellerSettlement.updateMany).not.toHaveBeenCalled();
  });

  it('allows only the buyer who owns a delivered order to confirm receipt', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'DELIVERED', userId: 'u1' }));

    await expect(service.completeMyOrder('u2', 'o1')).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('buyer receipt confirmation completes the order through the escrow transaction', async () => {
    const delivered = makeOrder({ status: 'DELIVERED', userId: 'u1', deliveredAt: new Date() });
    const completed = makeOrder({ status: 'COMPLETED', userId: 'u1', completedAt: new Date() });
    prisma.order.findUnique.mockResolvedValueOnce(delivered).mockResolvedValue(completed);

    const tx = makeTx();
    tx.order.findUnique.mockResolvedValue({
      id: 'o1',
      status: 'DELIVERED',
      deliveredAt: delivered.deliveredAt,
      updatedAt: delivered.updatedAt,
      paymentId: 'pay1',
      shopId: 'shop1',
    });
    tx.sellerSettlement.findUnique.mockResolvedValue({ sellerAmount: new Prisma.Decimal('190000.00') });
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    const result = await service.completeMyOrder('u1', 'o1');

    expect(result.status).toBe('COMPLETED');
    expect(walletsService.releaseOrderHold).toHaveBeenCalledTimes(1);
  });

  it('credits the wallet with the settlement sellerAmount, not a recomputed value', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.order.findMany.mockResolvedValue([]);

    const tx = makeTx();
    tx.sellerSettlement.create.mockResolvedValue({ sellerAmount: new Prisma.Decimal('190000.00') });
    tx.order.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...makeOrder({ id: data.id, shopId: data.shopId }),
      ...data,
    }));
    tx.inventory.updateMany.mockResolvedValue({ count: 1 });
    tx.cart.findUnique.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    await service.createOrdersFromPayment('pay1');

    expect(walletsService.creditOrderSettlement).toHaveBeenCalledTimes(2);
    expect(walletsService.creditOrderSettlement).toHaveBeenCalledWith(
      'pay1',
      expect.any(String),
      'shop1',
      new Prisma.Decimal('190000.00'),
      tx,
    );
  });
});
