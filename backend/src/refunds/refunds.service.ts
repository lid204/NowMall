import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

type SerializedRefund = {
  id: string;
  returnId: string;
  orderId: string;
  paymentId: string;
  amount: string;
  status: string;
  reason: string | null;
  processedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  order?: { id: string; orderCode: string; status: string } | null;
  return?: { id: string; status: string; reason: string } | null;
};

function serialize(r: Record<string, unknown>): SerializedRefund {
  const base: SerializedRefund = {
    id: r.id as string,
    returnId: r.returnId as string,
    orderId: r.orderId as string,
    paymentId: r.paymentId as string,
    amount: new Prisma.Decimal(r.amount as string | number).toFixed(2),
    status: r.status as string,
    reason: (r.reason as string | null) ?? null,
    processedAt: (r.processedAt as Date | null) ?? null,
    createdAt: r.createdAt as Date,
    updatedAt: r.updatedAt as Date,
  };
  if (r.order) base.order = r.order as SerializedRefund['order'];
  if (r.return) base.return = r.return as SerializedRefund['return'];
  return base;
}

@Injectable()
export class RefundsService {
  constructor(private readonly prisma: PrismaService) {}

  async listAdminRefunds(
    opts: { status?: string; page?: number; limit?: number } = {},
  ): Promise<{ data: SerializedRefund[]; meta: { page: number; limit: number; total: number; totalPages: number } }> {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 20));
    const where: Record<string, unknown> = {};
    if (opts.status) where.status = opts.status;
    const [rows, total] = await Promise.all([
      this.prisma.refund.findMany({
        where: where as never,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          order: { select: { id: true, orderCode: true, status: true } },
          return: { select: { id: true, status: true, reason: true } },
        },
      }),
      this.prisma.refund.count({ where: where as never }),
    ]);
    return {
      data: rows.map((r) => serialize(r as unknown as Record<string, unknown>)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getAdminRefund(id: string): Promise<SerializedRefund> {
    const refund = await this.prisma.refund.findUnique({
      where: { id },
      include: {
        order: { select: { id: true, orderCode: true, status: true } },
        return: { select: { id: true, status: true, reason: true } },
      },
    });
    if (refund == null) throw new NotFoundException('Refund not found');
    return serialize(refund as unknown as Record<string, unknown>);
  }
}
