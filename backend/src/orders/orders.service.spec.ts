import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
    order: { create: vi.fn() },
    orderItem: { create: vi.fn() },
    orderStatusHistory: { create: vi.fn() },
    inventory: { findUnique: vi.fn(), update: vi.fn() },
    cart: { findUnique: vi.fn() },
    cartItem: { deleteMany: vi.fn() },
    platformFee: { create: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
    sellerSettlement: { create: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
    financialTransaction: {
      create: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(0),
    },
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
      count: vi.fn(),
    },
    orderItem: { create: vi.fn() },
    orderStatusHistory: { create: vi.fn() },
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

function makeFeeService() {
  return { feeRate: vi.fn().mockReturnValue(new Prisma.Decimal('0.05')) };
}

function makeShippingService() {
  return { calc: vi.fn().mockReturnValue({ shippingFee: 30000, shippingDiscountAmount: 0, customerShippingPaid: 30000, shippingSubsidy: 0 }) };
}

describe('OrdersService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: OrdersService;
  let financeService: ReturnType<typeof makeFinanceService>;
  let feeService: ReturnType<typeof makeFeeService>;
  let shippingService: ReturnType<typeof makeShippingService>;

  beforeEach(() => {
    prisma = makePrisma();
    financeService = makeFinanceService();
    feeService = makeFeeService();
    shippingService = makeShippingService();
    service = new OrdersService(prisma as never, financeService as never, feeService as never, shippingService as never);
    vi.clearAllMocks();
  });

  it('creates multi-shop orders from payment snapshot', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.order.findMany.mockResolvedValue([]); // idempotent check: no existing orders

    const tx = makeTx();
    tx.order.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...makeOrder({ id: data.id, shopId: data.shopId }),
      ...data,
    }));
    tx.inventory.findUnique.mockResolvedValue({ productId: 'p1', quantity: 10 });
    tx.cart.findUnique.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));

    const orders = await service.createOrdersFromPayment('pay1');
    expect(orders).toHaveLength(2);
    expect(tx.order.create).toHaveBeenCalledTimes(2);
    expect(tx.orderItem.create).toHaveBeenCalledTimes(2);
    expect(tx.orderStatusHistory.create).toHaveBeenCalledTimes(2);
    expect(tx.inventory.update).toHaveBeenCalledTimes(2);
    expect(financeService.financialTxnsForShop).toHaveBeenCalledTimes(2);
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
    tx.inventory.findUnique.mockResolvedValue({ productId: 'p1', quantity: 1 }); // < needed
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

  it('403s seller order for other shop', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ shopId: 'shop1' }));
    await expect(service.getSellerOrder('s2', 'shop2', 'o1')).rejects.toThrow(ForbiddenException);
  });

  it('advances seller order with valid transition', async () => {
    prisma.order.findUnique
      .mockResolvedValueOnce(makeOrder({ status: 'PACKED' }))
      .mockResolvedValueOnce(makeOrder({ status: 'SHIPPING' }))
      .mockResolvedValue(makeOrder({ status: 'SHIPPING' }));
    prisma.$transaction.mockResolvedValue([{ status: 'SHIPPING' }, {}]);
    const result = await service.updateSellerOrderStatus('s1', 'shop1', 'o1', 'SHIPPING');
    expect(result.status).toBe('SHIPPING');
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
});
