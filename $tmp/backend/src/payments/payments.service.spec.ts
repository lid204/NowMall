import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentsService } from './payments.service.js';

function makePayment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pay1',
    userId: 'u1',
    amount: new Prisma.Decimal('100000.00'),
    status: 'PENDING',
    paymentMethod: 'VNPAY',
    vnpTxnRef: 'txnref1',
    vnpAmount: 100000,
    itemsSnapshot: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makePrisma() {
  return {
    payment: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findMany: vi.fn(),
    },
    paymentTransaction: { findFirst: vi.fn(), create: vi.fn(), findMany: vi.fn() },
    order: { findFirst: vi.fn() },
    shop: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  };
}

function makeCheckout(summary: Record<string, unknown> = {}) {
  return {
    prepare: vi.fn().mockResolvedValue({
      items: [],
      shops: [],
      subtotal: '100000.00',
      total: '100000.00',
      itemCount: 1,
      paymentMethod: 'VNPAY',
      ...summary,
    }),
  };
}

function makeOrdersService() {
  return { createOrdersFromPayment: vi.fn().mockResolvedValue([]) };
}

function makeMailService() {
  return { sendOrderConfirmation: vi.fn().mockResolvedValue(undefined) };
}

describe('PaymentsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let checkout: ReturnType<typeof makeCheckout>;
  let vnpay: {
    buildPaymentUrl: ReturnType<typeof vi.fn>;
    verifyQuery: ReturnType<typeof vi.fn>;
    verifyAmount: ReturnType<typeof vi.fn>;
    verifyTxnRef: ReturnType<typeof vi.fn>;
  };
  let ordersService: ReturnType<typeof makeOrdersService>;
  let mailService: ReturnType<typeof makeMailService>;
  let service: PaymentsService;

  beforeEach(() => {
    prisma = makePrisma();
    checkout = makeCheckout();
    vnpay = {
      buildPaymentUrl: vi.fn().mockReturnValue('https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_SecureHash=abc'),
      verifyQuery: vi.fn(),
      verifyAmount: vi.fn().mockReturnValue(true),
      verifyTxnRef: vi.fn().mockReturnValue(true),
    };
    ordersService = makeOrdersService();
    mailService = makeMailService();
    service = new PaymentsService(
      prisma as never,
      checkout as never,
      vnpay as never,
      ordersService as never,
      mailService as never,
    );
    vi.clearAllMocks();
    checkout.prepare.mockResolvedValue({
      items: [],
      shops: [],
      subtotal: '100000.00',
      productAmount: '100000.00',
      sellerDiscountAmount: '0.00',
      adminDiscountAmount: '0.00',
      shippingFee: '30000.00',
      shippingDiscountAmount: '0.00',
      customerPaidAmount: '130000.00',
      distanceKm: null,
      freeship: false,
      discountBearer: null,
      promotionCode: null,
      total: '130000.00',
      itemCount: 1,
      paymentMethod: 'VNPAY',
    });
    vnpay.buildPaymentUrl.mockReturnValue('https://sandbox.vnpayment.vn/pay?vnp_SecureHash=abc');
    vnpay.verifyAmount.mockReturnValue(true);
    vnpay.verifyTxnRef.mockReturnValue(true);
    // Interactive transaction runs the callback against the same mock prisma,
    // mirroring how a real tx client sees uncommitted writes of its own tx.
    prisma.$transaction.mockImplementation(async (fn: (c: unknown) => unknown) => fn(prisma));
    prisma.payment.updateMany.mockResolvedValue({ count: 1 });
  });

  it('creates a PENDING payment with VNPAY URL (total from backend)', async () => {
    prisma.payment.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    const result = await service.createVnpayPayment('u1');
    expect(checkout.prepare).toHaveBeenCalledWith('u1', undefined, undefined, undefined);
    expect(prisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u1',
          status: 'PENDING',
          paymentMethod: 'VNPAY',
          vnpAmount: 130000,
        }),
      }),
    );
    expect(result.payment.status).toBe('PENDING');
    expect(result.paymentUrl).toContain('sandbox.vnpayment.vn');
    expect(vnpay.buildPaymentUrl).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 130000, txnRef: expect.any(String) }),
    );
  });

  it('passes addressId to checkout and stores its immutable snapshot', async () => {
    const shippingAddress = {
      addressId: 'addr1',
      receiverName: 'Nguyễn Văn A',
      phoneNumber: '0900000000',
      province: 'Hà Nội',
      district: 'Cầu Giấy',
      ward: 'Dịch Vọng',
      streetAddress: 'Số 1 đường Láng',
    };
    checkout.prepare.mockResolvedValue({
      items: [],
      shops: [],
      subtotal: '100000.00',
      productAmount: '100000.00',
      sellerDiscountAmount: '0.00',
      adminDiscountAmount: '0.00',
      shippingFee: '30000.00',
      shippingDiscountAmount: '0.00',
      customerPaidAmount: '130000.00',
      distanceKm: null,
      freeship: false,
      discountBearer: null,
      promotionCode: null,
      total: '130000.00',
      itemCount: 1,
      paymentMethod: 'VNPAY',
      shippingAddress,
    });
    prisma.payment.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await service.createVnpayPayment('u1', ['ci1'], 'SAVE10', 'addr1');

    expect(checkout.prepare).toHaveBeenCalledWith('u1', ['ci1'], 'SAVE10', 'addr1');
    expect(prisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          itemsSnapshot: expect.objectContaining({ shippingAddress }),
        }),
      }),
    );
  });

  it('rejects empty checkout before creating payment', async () => {
    checkout.prepare.mockRejectedValue(new BadRequestException('Checkout items list is empty'));
    await expect(service.createVnpayPayment('u1')).rejects.toThrow(BadRequestException);
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it('does not mark SUCCESS when signature is invalid', async () => {
    vnpay.verifyQuery.mockReturnValue({ valid: false, params: {}, reason: 'signature mismatch' });
    await expect(service.handleVnpayReturn({ vnp_TxnRef: 'txnref1' })).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(prisma.paymentTransaction.create).not.toHaveBeenCalled();
  });

  it('updates payment to SUCCESS on valid response code 00 and sends mail only after commit', async () => {
    vnpay.verifyQuery.mockReturnValue({
      valid: true,
      params: {
        vnp_TxnRef: 'txnref1',
        vnp_Amount: '10000000',
        vnp_ResponseCode: '00',
        vnp_TransactionNo: 'VN123',
        vnp_BankCode: 'NCB',
        vnp_PayDate: '20260923190000',
      },
    });
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});
    prisma.payment.update.mockResolvedValue(makePayment({ status: 'SUCCESS' }));
    ordersService.createOrdersFromPayment.mockResolvedValue([{ id: 'order1' }]);
    let transactionCommitted = false;
    prisma.$transaction.mockImplementation(async (fn: (c: unknown) => unknown) => {
      const result = await fn(prisma);
      expect(mailService.sendOrderConfirmation).not.toHaveBeenCalled();
      transactionCommitted = true;
      return result;
    });
    mailService.sendOrderConfirmation.mockImplementation(async () => {
      expect(transactionCommitted).toBe(true);
    });

    const result = await service.handleVnpayReturn({ vnp_TxnRef: 'txnref1' });
    expect(result.status).toBe('SUCCESS');
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { id: 'pay1', status: 'PENDING' },
      data: { status: 'SUCCESS' },
    });
    expect(prisma.paymentTransaction.create).toHaveBeenCalledTimes(1);
    expect(ordersService.createOrdersFromPayment).toHaveBeenCalledWith('pay1', prisma);
    expect(mailService.sendOrderConfirmation).toHaveBeenCalledWith('order1');
  });

  it('marks FAILED when response code is not 00', async () => {
    vnpay.verifyQuery.mockReturnValue({
      valid: true,
      params: {
        vnp_TxnRef: 'txnref1',
        vnp_Amount: '10000000',
        vnp_ResponseCode: '24',
        vnp_TransactionNo: 'VN124',
        vnp_BankCode: 'NCB',
        vnp_PayDate: '20260923190100',
      },
    });
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});
    prisma.payment.update.mockResolvedValue(makePayment({ status: 'FAILED' }));

    const result = await service.handleVnpayReturn({ vnp_TxnRef: 'txnref1' });
    expect(result.status).toBe('FAILED');
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { id: 'pay1', status: 'PENDING' },
      data: { status: 'FAILED' },
    });
    expect(ordersService.createOrdersFromPayment).not.toHaveBeenCalled();
  });

  it('does not duplicate PaymentTransaction on repeated callback (idempotent)', async () => {
    vnpay.verifyQuery.mockReturnValue({
      valid: true,
      params: {
        vnp_TxnRef: 'txnref1',
        vnp_Amount: '10000000',
        vnp_ResponseCode: '00',
        vnp_TransactionNo: 'VN123',
        vnp_BankCode: 'NCB',
        vnp_PayDate: '20260923190000',
      },
    });
    prisma.payment.findUnique.mockResolvedValue(makePayment({ status: 'SUCCESS' }));
    // existing transaction already present
    prisma.paymentTransaction.findFirst.mockResolvedValue({ id: 'txn1' });

    const result = await service.handleVnpayReturn({ vnp_TxnRef: 'txnref1' });
    expect(prisma.paymentTransaction.create).not.toHaveBeenCalled();
    expect(result.status).toBe('SUCCESS'); // payment already SUCCESS — kept
  });

  it('does not send confirmation mail for a duplicate SUCCESS callback', async () => {
    vnpay.verifyQuery.mockReturnValue({
      valid: true,
      params: {
        vnp_TxnRef: 'txnref1',
        vnp_Amount: '10000000',
        vnp_ResponseCode: '00',
        vnp_TransactionNo: 'VN123',
        vnp_BankCode: 'NCB',
        vnp_PayDate: '20260923190000',
      },
    });
    prisma.payment.findUnique.mockResolvedValue(makePayment({ status: 'SUCCESS' }));
    prisma.paymentTransaction.findFirst.mockResolvedValue({ id: 'txn1' });

    await service.handleVnpayReturn({ vnp_TxnRef: 'txnref1' });

    expect(ordersService.createOrdersFromPayment).not.toHaveBeenCalled();
    expect(mailService.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('does not send confirmation mail for a FAILED payment callback', async () => {
    vnpay.verifyQuery.mockReturnValue({
      valid: true,
      params: {
        vnp_TxnRef: 'txnref1',
        vnp_Amount: '10000000',
        vnp_ResponseCode: '24',
        vnp_TransactionNo: 'VN124',
        vnp_BankCode: 'NCB',
        vnp_PayDate: '20260923190100',
      },
    });
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});
    prisma.payment.update.mockResolvedValue(makePayment({ status: 'FAILED' }));

    await service.handleVnpayReturn({ vnp_TxnRef: 'txnref1' });

    expect(mailService.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('an SMTP failure after commit does not change a successful payment response', async () => {
    vnpay.verifyQuery.mockReturnValue({
      valid: true,
      params: {
        vnp_TxnRef: 'txnref1',
        vnp_Amount: '10000000',
        vnp_ResponseCode: '00',
        vnp_TransactionNo: 'VN123',
        vnp_BankCode: 'NCB',
        vnp_PayDate: '20260923190000',
      },
    });
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});
    ordersService.createOrdersFromPayment.mockResolvedValue([{ id: 'order1' }]);
    mailService.sendOrderConfirmation.mockRejectedValue(new Error('smtp unavailable'));
    const error = vi.spyOn((service as unknown as { logger: { error: (...args: unknown[]) => void } }).logger, 'error');

    await expect(service.handleVnpayReturn({ vnp_TxnRef: 'txnref1' })).resolves.toMatchObject({
      status: 'SUCCESS',
    });
    await Promise.resolve();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('order1'));
  });

  it('marks FAILED when amount does not match (tampering)', async () => {
    vnpay.verifyQuery.mockReturnValue({
      valid: true,
      params: {
        vnp_TxnRef: 'txnref1',
        vnp_Amount: '1',
        vnp_ResponseCode: '00',
        vnp_TransactionNo: 'VN999',
        vnp_BankCode: 'NCB',
        vnp_PayDate: '20260923190200',
      },
    });
    vnpay.verifyAmount.mockReturnValue(false);
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});
    prisma.payment.update.mockResolvedValue(makePayment({ status: 'FAILED' }));

    const result = await service.handleVnpayReturn({ vnp_TxnRef: 'txnref1' });
    expect(result.status).toBe('FAILED');
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { id: 'pay1', status: 'PENDING' },
      data: { status: 'FAILED' },
    });
  });

  it('throws 404 for unknown vnp_TxnRef', async () => {
    vnpay.verifyQuery.mockReturnValue({ valid: true, params: { vnp_TxnRef: 'missing' } });
    prisma.payment.findUnique.mockResolvedValue(null);
    await expect(service.handleVnpayReturn({ vnp_TxnRef: 'missing' })).rejects.toThrow(
      NotFoundException,
    );
  });

  // ── Phase F5: VNPAY IPN contract ─────────────────────────────────────

  function ipnParams(overrides: Record<string, string> = {}) {
    return {
      valid: true,
      params: {
        vnp_TxnRef: 'txnref1',
        vnp_Amount: '10000000',
        vnp_ResponseCode: '00',
        vnp_TransactionNo: 'VN123',
        vnp_BankCode: 'NCB',
        vnp_PayDate: '20260923190000',
        ...overrides,
      },
    };
  }

  it('IPN: RspCode 00 and orders created on first success callback', async () => {
    vnpay.verifyQuery.mockReturnValue(ipnParams());
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});

    const result = await service.handleVnpayIpn(ipnParams().params);
    expect(result).toEqual({ RspCode: '00', Message: 'Confirm Success' });
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { id: 'pay1', status: 'PENDING' },
      data: { status: 'SUCCESS' },
    });
    expect(ordersService.createOrdersFromPayment).toHaveBeenCalledWith('pay1', prisma);
  });

  it('IPN: returns RspCode 99 when transactional order/escrow finalization fails', async () => {
    vnpay.verifyQuery.mockReturnValue(ipnParams());
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});
    ordersService.createOrdersFromPayment.mockRejectedValue(new Error('escrow wallet write failed'));

    const result = await service.handleVnpayIpn(ipnParams().params);

    expect(result).toEqual({ RspCode: '99', Message: 'Unknown error' });
    // The order/escrow work receives the exact interactive tx client. Throwing
    // from it rejects that transaction instead of acknowledging a false credit.
    expect(ordersService.createOrdersFromPayment).toHaveBeenCalledWith('pay1', prisma);
  });

  it('browser return: propagates transactional order/escrow failure', async () => {
    vnpay.verifyQuery.mockReturnValue(ipnParams());
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});
    ordersService.createOrdersFromPayment.mockRejectedValue(new Error('escrow wallet write failed'));

    await expect(service.handleVnpayReturn(ipnParams().params)).rejects.toThrow(
      'escrow wallet write failed',
    );
    expect(ordersService.createOrdersFromPayment).toHaveBeenCalledWith('pay1', prisma);
  });

  it('IPN: RspCode 02 without any update when payment already confirmed', async () => {
    vnpay.verifyQuery.mockReturnValue(ipnParams());
    prisma.payment.findUnique.mockResolvedValue(makePayment({ status: 'SUCCESS' }));

    const result = await service.handleVnpayIpn(ipnParams().params);
    expect(result).toEqual({ RspCode: '02', Message: 'Order already confirmed' });
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(prisma.paymentTransaction.create).not.toHaveBeenCalled();
    expect(ordersService.createOrdersFromPayment).not.toHaveBeenCalled();
  });

  it('IPN: RspCode 02 for CANCELLED payment (terminal state)', async () => {
    vnpay.verifyQuery.mockReturnValue(ipnParams());
    prisma.payment.findUnique.mockResolvedValue(makePayment({ status: 'CANCELLED' }));

    const result = await service.handleVnpayIpn(ipnParams().params);
    expect(result).toEqual({ RspCode: '02', Message: 'Order already confirmed' });
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
  });

  it('IPN: RspCode 97 on invalid checksum', async () => {
    vnpay.verifyQuery.mockReturnValue({ valid: false, params: {}, reason: 'signature mismatch' });
    const result = await service.handleVnpayIpn({});
    expect(result).toEqual({ RspCode: '97', Message: 'Invalid Checksum' });
    expect(prisma.payment.findUnique).not.toHaveBeenCalled();
  });

  it('IPN: RspCode 01 for unknown vnp_TxnRef', async () => {
    vnpay.verifyQuery.mockReturnValue(ipnParams({ vnp_TxnRef: 'ghost' }));
    prisma.payment.findUnique.mockResolvedValue(null);
    const result = await service.handleVnpayIpn(ipnParams({ vnp_TxnRef: 'ghost' }).params);
    expect(result).toEqual({ RspCode: '01', Message: 'Order not found' });
  });

  it('IPN: RspCode 04 on amount mismatch (payment marked FAILED)', async () => {
    vnpay.verifyQuery.mockReturnValue(ipnParams({ vnp_Amount: '1' }));
    vnpay.verifyAmount.mockReturnValue(false);
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});
    prisma.payment.update.mockResolvedValue(makePayment({ status: 'FAILED' }));

    const result = await service.handleVnpayIpn(ipnParams({ vnp_Amount: '1' }).params);
    expect(result).toEqual({ RspCode: '04', Message: 'Invalid Amount' });
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { id: 'pay1', status: 'PENDING' },
      data: { status: 'FAILED' },
    });
    expect(ordersService.createOrdersFromPayment).not.toHaveBeenCalled();
  });

  it('IPN: RspCode 00 acks a user-cancelled transaction (non-00 response code)', async () => {
    vnpay.verifyQuery.mockReturnValue(ipnParams({ vnp_ResponseCode: '24' }));
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});

    const result = await service.handleVnpayIpn(ipnParams({ vnp_ResponseCode: '24' }).params);
    expect(result).toEqual({ RspCode: '00', Message: 'Confirm Success' });
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { id: 'pay1', status: 'PENDING' },
      data: { status: 'FAILED' },
    });
    expect(ordersService.createOrdersFromPayment).not.toHaveBeenCalled();
  });

  it('dev finalize also works in production (thesis demo runs production builds)', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      prisma.payment.findUnique.mockResolvedValue(makePayment({ status: 'SUCCESS' }));
      const result = await service.devFinalizePayment('pay1', { userId: 'admin1', role: 'ADMIN' });
      expect(result.status).toBe('SUCCESS');
      expect(prisma.payment.findUnique).toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
    }
  });

  it('dev finalize rejects a seller who does not own an order on the payment', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.order.findFirst.mockResolvedValue(null);

    await expect(
      service.devFinalizePayment('pay1', { userId: 'seller2', role: 'SELLER' }),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.order.findFirst).toHaveBeenCalledWith({
      where: { paymentId: 'pay1', shop: { ownerId: 'seller2' } },
      select: { id: true },
    });
    // No snapshot shops on this payment → the snapshot fallback must not run.
    expect(prisma.shop.findFirst).not.toHaveBeenCalled();
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
  });

  it('dev finalize authorizes a seller via the checkout snapshot when no orders exist yet', async () => {
    // The primary dev-finalize scenario: a stuck PENDING payment has no
    // orders (they are only created on SUCCESS), so authorization must come
    // from the payment's itemsSnapshot shop list.
    prisma.payment.findUnique.mockResolvedValue(
      makePayment({
        itemsSnapshot: {
          items: [],
          shops: [{ shopId: 'shop1', shopName: 'Shop 1', subtotal: '100000.00', itemIds: [] }],
          total: '100000.00',
        },
      }),
    );
    prisma.order.findFirst.mockResolvedValue(null);
    prisma.shop.findFirst.mockResolvedValue({ id: 'shop1' });
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});

    const result = await service.devFinalizePayment('pay1', { userId: 'seller1', role: 'SELLER' });

    expect(prisma.shop.findFirst).toHaveBeenCalledWith({
      where: { id: { in: ['shop1'] }, ownerId: 'seller1' },
      select: { id: true },
    });
    expect(result.status).toBe('SUCCESS');
    expect(ordersService.createOrdersFromPayment).toHaveBeenCalledWith('pay1', prisma);
  });

  it('dev finalize still rejects a seller who owns neither an order nor a snapshot shop', async () => {
    prisma.payment.findUnique.mockResolvedValue(
      makePayment({
        itemsSnapshot: {
          items: [],
          shops: [{ shopId: 'shop1', shopName: 'Shop 1', subtotal: '100000.00', itemIds: [] }],
          total: '100000.00',
        },
      }),
    );
    prisma.order.findFirst.mockResolvedValue(null);
    prisma.shop.findFirst.mockResolvedValue(null);

    await expect(
      service.devFinalizePayment('pay1', { userId: 'seller2', role: 'SELLER' }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
  });

  it('dev finalize lets an owning seller atomically finalize orders and escrow', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.order.findFirst.mockResolvedValue({ id: 'order1' });
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});

    const result = await service.devFinalizePayment('pay1', {
      userId: 'seller1',
      role: 'SELLER',
    });

    expect(result.status).toBe('SUCCESS');
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { id: 'pay1', status: 'PENDING' },
      data: { status: 'SUCCESS' },
    });
    expect(prisma.paymentTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        paymentId: 'pay1',
        amount: 100000,
        responseCode: '00',
        transactionNo: 'DEV-MANUAL',
        rawData: { devFinalize: 'true', byUser: 'seller1' },
      }),
    });
    expect(ordersService.createOrdersFromPayment).toHaveBeenCalledWith('pay1', prisma);
  });

  it('dev finalize sends confirmation mail after its transaction commits', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.order.findFirst.mockResolvedValue({ id: 'order1' });
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});
    ordersService.createOrdersFromPayment.mockResolvedValue([{ id: 'order1' }, { id: 'order2' }]);
    let transactionCommitted = false;
    prisma.$transaction.mockImplementation(async (fn: (c: unknown) => unknown) => {
      const result = await fn(prisma);
      expect(mailService.sendOrderConfirmation).not.toHaveBeenCalled();
      transactionCommitted = true;
      return result;
    });
    mailService.sendOrderConfirmation.mockImplementation(async () => {
      expect(transactionCommitted).toBe(true);
    });

    const result = await service.devFinalizePayment('pay1', {
      userId: 'admin1',
      role: 'ADMIN',
    });

    expect(result.status).toBe('SUCCESS');
    expect(mailService.sendOrderConfirmation).toHaveBeenCalledTimes(2);
    expect(mailService.sendOrderConfirmation).toHaveBeenCalledWith('order1');
    expect(mailService.sendOrderConfirmation).toHaveBeenCalledWith('order2');
  });

  it('dev finalize lets ADMIN proceed without a seller ownership query', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment());
    prisma.paymentTransaction.findFirst.mockResolvedValue(null);
    prisma.paymentTransaction.create.mockResolvedValue({});

    const result = await service.devFinalizePayment('pay1', {
      userId: 'admin1',
      role: 'ADMIN',
    });

    expect(result.status).toBe('SUCCESS');
    expect(prisma.order.findFirst).not.toHaveBeenCalled();
    expect(ordersService.createOrdersFromPayment).toHaveBeenCalledWith('pay1', prisma);
  });

  it('dev finalize is idempotent for an already terminal payment', async () => {
    prisma.payment.findUnique.mockResolvedValue(makePayment({ status: 'SUCCESS' }));

    const result = await service.devFinalizePayment('pay1', {
      userId: 'admin1',
      role: 'ADMIN',
    });

    expect(result.status).toBe('SUCCESS');
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(prisma.paymentTransaction.create).not.toHaveBeenCalled();
    expect(ordersService.createOrdersFromPayment).not.toHaveBeenCalled();
  });

  it('dev finalize returns the winner when its compare-and-set loses the race', async () => {
    prisma.payment.findUnique
      .mockResolvedValueOnce(makePayment())
      .mockResolvedValueOnce(makePayment({ status: 'SUCCESS' }));
    prisma.payment.updateMany.mockResolvedValue({ count: 0 });

    const result = await service.devFinalizePayment('pay1', {
      userId: 'admin1',
      role: 'ADMIN',
    });

    expect(result.status).toBe('SUCCESS');
    expect(prisma.paymentTransaction.create).not.toHaveBeenCalled();
    expect(ordersService.createOrdersFromPayment).not.toHaveBeenCalled();
  });

  it('lists only own payments', async () => {
    prisma.payment.findMany.mockResolvedValue([makePayment()]);
    const rows = await service.listMyPayments('u1');
    expect(prisma.payment.findMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      orderBy: { createdAt: 'desc' },
    });
    expect(rows[0].amount).toBe('100000.00');
  });
});
