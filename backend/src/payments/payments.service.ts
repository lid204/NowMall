import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import type { Payment, PaymentTransaction } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { serializeDecimal } from '../common/serializers.js';
import { CheckoutService } from '../checkout/checkout.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { VnpayService } from './vnpay.service.js';

export type SerializedPayment = Omit<Payment, 'amount'> & { amount: string };

function serialize(p: Payment): SerializedPayment {
  return { ...p, amount: serializeDecimal(p.amount) } as SerializedPayment;
}

export type CreateVnpayPaymentResult = {
  payment: SerializedPayment;
  paymentUrl: string;
};

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly checkoutService: CheckoutService,
    private readonly vnpay: VnpayService,
    @Inject(forwardRef(() => OrdersService))
    private readonly ordersService?: OrdersService | null,
  ) {}

  async createVnpayPayment(userId: string, itemIds?: string[]): Promise<CreateVnpayPaymentResult> {
    const summary = await this.checkoutService.prepare(userId, itemIds);

    // Reuse an existing PENDING payment only by creating a new one:
    // multiple payments are allowed (idempotency is enforced on vnp_TxnRef per record).
    const amountDong = (() => {
      const n = Number(summary.total);
      if (!Number.isFinite(n) || n <= 0) {
        throw new BadRequestException('Invalid checkout total');
      }
      return Math.trunc(n);
    })();

    const id = this.newId();
    const txnRef = `${id.slice(0, 8)}${Date.now().toString(36)}`;

    const payment = await this.prisma.payment.create({
      data: {
        id,
        userId,
        amount: new Prisma.Decimal(amountDong.toFixed(2)),
        status: 'PENDING',
        paymentMethod: 'VNPAY',
        vnpTxnRef: txnRef,
        vnpAmount: amountDong,
        itemsSnapshot: {
          items: summary.items.map((i) => ({
            productId: i.productId,
            name: i.product.name,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            lineTotal: i.lineTotal,
            shopId: i.shop.id,
          })),
          shops: summary.shops,
          total: summary.total,
        },
      },
    });

    const paymentUrl = this.vnpay.buildPaymentUrl({
      amount: amountDong,
      txnRef,
      orderInfo: `NowMall payment ${payment.id}`,
      ipAddress: '127.0.0.1',
    });

    return { payment: serialize(payment), paymentUrl };
  }

  async listMyPayments(userId: string): Promise<SerializedPayment[]> {
    const rows = await this.prisma.payment.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serialize);
  }

  async getById(userId: string, id: string): Promise<{
    payment: SerializedPayment;
    transactions: PaymentTransaction[];
  }> {
    const payment = await this.prisma.payment.findFirst({ where: { id, userId } });
    if (payment == null) throw new NotFoundException('Payment not found');
    const transactions = await this.prisma.paymentTransaction.findMany({
      where: { paymentId: id },
      orderBy: { createdAt: 'desc' },
    });
    return { payment: serialize(payment), transactions };
  }

  async cancel(userId: string, id: string): Promise<SerializedPayment> {
    const payment = await this.prisma.payment.findFirst({ where: { id, userId } });
    if (payment == null) throw new NotFoundException('Payment not found');
    if (payment.status !== 'PENDING') {
      throw new ConflictException('Only PENDING payments can be cancelled');
    }
    const updated = await this.prisma.payment.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });
    return serialize(updated);
  }

  /**
   * Handle VNPAY return/IPN query after verifying signature.
   * Idempotent: the same (txnRef, responseCode, transactionNo, payDate) is recorded once.
   */
  async handleVnpayReturn(
    rawQuery: Record<string, string | string[] | undefined>,
  ): Promise<SerializedPayment> {
    const { valid, params, reason } = this.vnpay.verifyQuery(rawQuery);
    if (!valid) {
      throw new BadRequestException(`Invalid VNPAY signature${reason ? `: ${reason}` : ''}`);
    }

    const txnRef = params.vnp_TxnRef;
    if (txnRef == null || txnRef === '') {
      throw new BadRequestException('Missing vnp_TxnRef');
    }

    const payment = await this.prisma.payment.findUnique({
      where: { vnpTxnRef: txnRef },
    });
    if (payment == null) {
      throw new NotFoundException('Payment not found for vnp_TxnRef');
    }

    if (!this.vnpay.verifyTxnRef(params.vnp_TxnRef, payment.vnpTxnRef)) {
      throw new BadRequestException('Transaction reference mismatch');
    }
    if (!this.vnpay.verifyAmount(params.vnp_Amount, payment.vnpAmount)) {
      // Amount tampering — record as FAILED transaction, never SUCCESS.
      await this.recordTransactionOnce({
        paymentId: payment.id,
        provider: 'VNPAY',
        amount: Number(params.vnp_Amount ?? 0) || 0,
        status: 'FAILED',
        responseCode: params.vnp_ResponseCode,
        transactionNo: params.vnp_TransactionNo,
        bankCode: params.vnp_BankCode,
        payDate: params.vnp_PayDate,
        vnpSecureHash: params.vnp_SecureHash,
        rawData: params,
      });
      const failed = await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED' },
      });
      return serialize(failed);
    }

    const respCode = params.vnp_ResponseCode;
    const nextStatus: Payment['status'] =
      respCode === '00' ? 'SUCCESS' : 'FAILED';

    await this.recordTransactionOnce({
      paymentId: payment.id,
      provider: 'VNPAY',
      amount: Number(params.vnp_Amount) / 100,
      status: nextStatus === 'SUCCESS' ? 'SUCCESS' : 'FAILED',
      responseCode: respCode,
      transactionNo: params.vnp_TransactionNo,
      bankCode: params.vnp_BankCode,
      payDate: params.vnp_PayDate,
      vnpSecureHash: params.vnp_SecureHash,
      rawData: params,
    });

    // If payment already reached a terminal state, keep it (idempotent return).
    if (payment.status === 'SUCCESS' || payment.status === 'FAILED' || payment.status === 'CANCELLED') {
      // Phase 5: ensure orders exist (idempotent — createOrdersFromPayment handles duplicates)
      if (nextStatus === 'SUCCESS') {
        await this.ordersService?.createOrdersFromPayment(payment.id);
      }
      return serialize(payment);
    }

    const updated = await this.prisma.payment.update({
      where: { id: payment.id },
      data: { status: nextStatus },
    });

    // Phase 5: create orders from successful payment snapshot
    if (nextStatus === 'SUCCESS') {
      await this.ordersService?.createOrdersFromPayment(updated.id);
    }

    return serialize(updated);
  }

  /** Idempotency guard: one transaction per (payment, responseCode, transactionNo, payDate, bankCode). */
  private async recordTransactionOnce(data: {
    paymentId: string;
    provider: string;
    amount: number;
    status: PaymentTransaction['status'];
    responseCode?: string;
    transactionNo?: string;
    bankCode?: string;
    payDate?: string;
    vnpSecureHash?: string;
    rawData: Record<string, string>;
  }): Promise<void> {
    const existing = await this.prisma.paymentTransaction.findFirst({
      where: {
        paymentId: data.paymentId,
        responseCode: data.responseCode ?? null,
        transactionNo: data.transactionNo ?? null,
        payDate: data.payDate ?? null,
        bankCode: data.bankCode ?? null,
      },
    });
    if (existing != null) return;
    await this.prisma.paymentTransaction.create({ data: { ...data, rawData: data.rawData } });
  }

  private newId(): string {
    return (
      Math.random().toString(36).slice(2, 10) +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 6)
    );
  }
}
