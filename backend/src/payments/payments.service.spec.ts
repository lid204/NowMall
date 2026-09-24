import { BadRequestException, NotFoundException } from '@nestjs/common';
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
    payment: { create: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), findMany: vi.fn() },
    paymentTransaction: { findFirst: vi.fn(), create: vi.fn(), findMany: vi.fn() },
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
    service = new PaymentsService(prisma as never, checkout as never, vnpay as never, ordersService as never);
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
  });

  it('creates a PENDING payment with VNPAY URL (total from backend)', async () => {
    prisma.payment.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    const result = await service.createVnpayPayment('u1');
    expect(checkout.prepare).toHaveBeenCalledWith('u1', undefined, undefined);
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

  it('updates payment to SUCCESS on valid response code 00', async () => {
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

    const result = await service.handleVnpayReturn({ vnp_TxnRef: 'txnref1' });
    expect(result.status).toBe('SUCCESS');
    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: 'pay1' },
      data: { status: 'SUCCESS' },
    });
    expect(prisma.paymentTransaction.create).toHaveBeenCalledTimes(1);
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
    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: 'pay1' },
      data: { status: 'FAILED' },
    });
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
    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: 'pay1' },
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
