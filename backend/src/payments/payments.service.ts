import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import type { Payment, PaymentTransaction } from '@prisma/client';
import { Prisma, PrismaClient } from '@prisma/client';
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

  async createVnpayPayment(userId: string, itemIds?: string[], promotionCode?: string, addressId?: string): Promise<CreateVnpayPaymentResult> {
    const summary = await this.checkoutService.prepare(userId, itemIds, promotionCode, addressId);

    const amountDong = (() => {
      const n = Number(summary.customerPaidAmount);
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
          // Phase 7 finance snapshot
          productAmount: summary.productAmount,
          sellerDiscountAmount: summary.sellerDiscountAmount,
          adminDiscountAmount: summary.adminDiscountAmount,
          shippingFee: summary.shippingFee,
          shippingDiscountAmount: summary.shippingDiscountAmount,
          customerPaidAmount: summary.customerPaidAmount,
          distanceKm: summary.distanceKm,
          freeship: summary.freeship,
          promotionCode: summary.promotionCode,
          // Immutable delivery snapshot — order creation copies this verbatim
          // into order.shippingAddressSnapshot without re-reading the address book.
          shippingAddress: summary.shippingAddress,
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
   * Browser return route. It verifies the gateway response and returns the
   * serialized Payment expected by the result page. Finalization is atomic:
   * Payment status + per-shop Orders + inventory + cart all commit together.
   */
  async handleVnpayReturn(
    rawQuery: Record<string, string | string[] | undefined>,
  ): Promise<SerializedPayment> {
    const result = await this.processVnpayCallback(rawQuery);
    return serialize(result.payment);
  }

  /**
   * Server-to-server VNPAY IPN contract. Unlike the browser return route this
   * must never throw an HTML/HTTP error body: VNPAY expects RspCode/Message.
   */
  async handleVnpayIpn(
    rawQuery: Record<string, string | string[] | undefined>,
  ): Promise<{ RspCode: string; Message: string }> {
    const verification = this.vnpay.verifyQuery(rawQuery);
    if (!verification.valid) {
      return { RspCode: '97', Message: 'Invalid Checksum' };
    }

    try {
      const result = await this.processVerifiedVnpayParams(verification.params);
      if (result.amountMismatch) {
        return { RspCode: '04', Message: 'Invalid Amount' };
      }
      if (result.alreadyConfirmed) {
        return { RspCode: '02', Message: 'Order already confirmed' };
      }
      return { RspCode: '00', Message: 'Confirm Success' };
    } catch (err) {
      if (err instanceof NotFoundException) {
        return { RspCode: '01', Message: 'Order not found' };
      }
      if (err instanceof BadRequestException) {
        return { RspCode: '01', Message: 'Order not found' };
      }
      return { RspCode: '99', Message: 'Unknown error' };
    }
  }

  private async processVnpayCallback(
    rawQuery: Record<string, string | string[] | undefined>,
  ): Promise<{ payment: Payment; alreadyConfirmed: boolean; amountMismatch: boolean }> {
    const { valid, params, reason } = this.vnpay.verifyQuery(rawQuery);
    if (!valid) {
      throw new BadRequestException(`Invalid VNPAY signature${reason ? `: ${reason}` : ''}`);
    }
    return this.processVerifiedVnpayParams(params);
  }

  private async processVerifiedVnpayParams(
    params: Record<string, string>,
  ): Promise<{ payment: Payment; alreadyConfirmed: boolean; amountMismatch: boolean }> {
    const txnRef = params.vnp_TxnRef;
    if (txnRef == null || txnRef === '') {
      throw new BadRequestException('Missing vnp_TxnRef');
    }

    const payment = await this.prisma.payment.findUnique({ where: { vnpTxnRef: txnRef } });
    if (payment == null) {
      throw new NotFoundException('Payment not found for vnp_TxnRef');
    }
    if (!this.vnpay.verifyTxnRef(params.vnp_TxnRef, payment.vnpTxnRef)) {
      throw new BadRequestException('Transaction reference mismatch');
    }

    // SUCCESS/FAILED/CANCELLED are terminal. No transaction or order is
    // recreated for a duplicate browser return or IPN — and a late
    // amount-mismatched callback can never clobber a confirmed payment.
    if (payment.status !== 'PENDING') {
      return { payment, alreadyConfirmed: true, amountMismatch: false };
    }

    const txHost = this.prisma as unknown as PrismaClient;
    if (!this.vnpay.verifyAmount(params.vnp_Amount, payment.vnpAmount)) {
      // Tampered/mismatched amount: atomically claim PENDING → FAILED and write
      // its audit row. If another callback already won, preserve that terminal
      // status instead of overwriting a confirmed payment.
      return txHost.$transaction(async (tx) => {
        const claimed = await tx.payment.updateMany({
          where: { id: payment.id, status: 'PENDING' },
          data: { status: 'FAILED' },
        });
        if (claimed.count === 0) {
          const current = await tx.payment.findUnique({ where: { id: payment.id } });
          if (current == null) throw new NotFoundException('Payment not found');
          return { payment: current, alreadyConfirmed: true, amountMismatch: false };
        }
        await this.recordTransactionOnce(
          {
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
          },
          tx,
        );
        return {
          payment: { ...payment, status: 'FAILED' },
          alreadyConfirmed: false,
          amountMismatch: true,
        };
      });
    }

    const responseCode = params.vnp_ResponseCode;
    const nextStatus: Payment['status'] = responseCode === '00' ? 'SUCCESS' : 'FAILED';

    return txHost.$transaction(async (tx) => {
      // Atomic compare-and-set claims this callback. Concurrent duplicate IPNs
      // cannot both advance the same PENDING payment.
      const claimed = await tx.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: { status: nextStatus },
      });
      if (claimed.count === 0) {
        const current = await tx.payment.findUnique({ where: { id: payment.id } });
        if (current == null) throw new NotFoundException('Payment not found');
        return { payment: current, alreadyConfirmed: true, amountMismatch: false };
      }

      await this.recordTransactionOnce(
        {
          paymentId: payment.id,
          provider: 'VNPAY',
          amount: Number(params.vnp_Amount) / 100,
          status: nextStatus === 'SUCCESS' ? 'SUCCESS' : 'FAILED',
          responseCode,
          transactionNo: params.vnp_TransactionNo,
          bankCode: params.vnp_BankCode,
          payDate: params.vnp_PayDate,
          vnpSecureHash: params.vnp_SecureHash,
          rawData: params,
        },
        tx,
      );

      if (nextStatus === 'SUCCESS') {
        if (this.ordersService == null) {
          throw new Error('OrdersService is unavailable');
        }
        // Uses this SAME interactive transaction: split by shop, create order
        // items/finance, decrement inventory and clear selected cart rows.
        await this.ordersService.createOrdersFromPayment(payment.id, tx);
      }

      return {
        payment: { ...payment, status: nextStatus },
        alreadyConfirmed: false,
        amountMismatch: false,
      };
    });
  }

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
  }, client?: Prisma.TransactionClient): Promise<void> {
    const db = client ?? this.prisma;
    const existing = await db.paymentTransaction.findFirst({
      where: {
        paymentId: data.paymentId,
        responseCode: data.responseCode ?? null,
        transactionNo: data.transactionNo ?? null,
        payDate: data.payDate ?? null,
        bankCode: data.bankCode ?? null,
      },
    });
    if (existing != null) return;
    await db.paymentTransaction.create({ data: { ...data, rawData: data.rawData } });
  }

  private newId(): string {
    return (
      Math.random().toString(36).slice(2, 10) +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 6)
    );
  }
}
