import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateReturnDto } from './dto/return.dto.js';

type SerializedReturnItem = {
  id: string;
  returnId: string;
  orderItemId: string;
  quantity: number;
  createdAt: Date;
  orderItem?: { id: string; productName: string; unitPrice: string; quantity: number } | null;
};

type SerializedReturnHistory = {
  id: string;
  returnId: string;
  fromStatus: string | null;
  toStatus: string;
  changedByUserId: string | null;
  createdAt: Date;
};

type SerializedReturn = {
  id: string;
  userId: string;
  orderId: string;
  shopId: string;
  reason: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  items?: SerializedReturnItem[];
  history?: SerializedReturnHistory[];
  order?: { id: string; orderCode: string; status: string } | null;
  shop?: { id: string; name: string; slug: string } | null;
  user?: { id: string; fullName: string; email: string } | null;
  refund?: { id: string; amount: string; status: string } | null;
};

type ReturnRow = {
  id: string;
  userId: string;
  orderId: string;
  shopId: string;
  reason: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  items?: Array<{
    id: string;
    returnId: string;
    orderItemId: string;
    quantity: number;
    createdAt: Date;
    orderItem?: {
      id: string;
      productName: string;
      unitPrice: Prisma.Decimal | string | number;
      quantity: number;
      productId: string;
    } | null;
  }>;
  history?: Array<{
    id: string;
    returnId: string;
    fromStatus: string | null;
    toStatus: string;
    changedByUserId: string | null;
    createdAt: Date;
  }>;
  order?: { id: string; orderCode: string; status: string; paymentId: string } | null;
  shop?: { id: string; name: string; slug: string } | null;
  user?: { id: string; fullName: string; email: string } | null;
  refund?: { id: string; amount: Prisma.Decimal | string | number; status: string } | null;
};

const VALID_TRANSITIONS: Record<string, string[]> = {
  REQUESTED: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['RECEIVED'],
  RECEIVED: ['REFUNDING', 'COMPLETED'],
  REFUNDING: ['COMPLETED'],
  REJECTED: [],
  CANCELLED: [],
  COMPLETED: [],
};

function requireValidTransition(from: string | null, to: string): void {
  const allowed = VALID_TRANSITIONS[from ?? 'REQUESTED'] ?? [];
  if (!allowed.includes(to)) {
    throw new BadRequestException(`Invalid return transition: ${from ?? 'null'} → ${to}`);
  }
}

function newId(): string {
  return `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function serializeReturn(r: ReturnRow): SerializedReturn {
  const base: SerializedReturn = {
    id: r.id,
    userId: r.userId,
    orderId: r.orderId,
    shopId: r.shopId,
    reason: r.reason,
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
  if (Array.isArray(r.items)) {
    base.items = r.items.map((i) => ({
      id: i.id,
      returnId: i.returnId,
      orderItemId: i.orderItemId,
      quantity: i.quantity,
      createdAt: i.createdAt,
      ...(i.orderItem
        ? {
            orderItem: {
              id: i.orderItem.id,
              productName: i.orderItem.productName,
              unitPrice: new Prisma.Decimal(i.orderItem.unitPrice).toFixed(2),
              quantity: i.orderItem.quantity,
            },
          }
        : {}),
    }));
  }
  if (r.history) base.history = r.history;
  if (r.order) base.order = r.order;
  if (r.shop) base.shop = r.shop;
  if (r.user) base.user = r.user;
  if (r.refund) {
    base.refund = {
      id: r.refund.id,
      amount: new Prisma.Decimal(r.refund.amount).toFixed(2),
      status: r.refund.status,
    };
  }
  return base;
}

@Injectable()
export class ReturnsService {
  constructor(private readonly prisma: PrismaService) {}

  async createReturn(userId: string, dto: CreateReturnDto): Promise<SerializedReturn> {
    const orderId = dto.orderId.trim();
    const reason = dto.reason.trim();
    if (!orderId || !reason) throw new BadRequestException('orderId and reason are required');
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('At least one return item is required');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (order == null || order.userId !== userId) throw new NotFoundException('Order not found');
    if (!['DELIVERED', 'ARRIVED'].includes(order.status)) {
      throw new BadRequestException('Order is not eligible for return');
    }

    const ageMs = Date.now() - new Date(order.updatedAt).getTime();
    if (ageMs > 30 * 24 * 60 * 60 * 1000) {
      throw new BadRequestException('Return window has expired (30 days)');
    }

    const active = await this.prisma.return.findFirst({
      where: { orderId, status: { in: ['REQUESTED', 'APPROVED', 'RECEIVED', 'REFUNDING'] } },
    });
    if (active != null) {
      throw new ConflictException('An active return already exists for this order');
    }

    const orderItemMap = new Map(order.items.map((i) => [i.id, i]));
    for (const ri of dto.items) {
      const oi = orderItemMap.get(ri.orderItemId);
      if (oi == null) throw new BadRequestException(`Order item ${ri.orderItemId} not found in order`);
      if (ri.quantity <= 0 || ri.quantity > oi.quantity) {
        throw new BadRequestException(`Invalid quantity for item ${ri.orderItemId}`);
      }
    }
    const ids = dto.items.map((i) => i.orderItemId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Duplicate order items in return request');
    }

    const returnId = newId();
    const created = await this.prisma.$transaction(async (tx) => {
      await tx.return.create({
        data: { id: returnId, userId, orderId, shopId: order.shopId, reason, status: 'REQUESTED' },
      });
      for (const ri of dto.items) {
        await tx.returnItem.create({
          data: { id: newId(), returnId, orderItemId: ri.orderItemId, quantity: ri.quantity },
        });
      }
      await tx.returnStatusHistory.create({
        data: { id: newId(), returnId, fromStatus: null, toStatus: 'REQUESTED', changedByUserId: userId },
      });
      return tx.return.findUnique({
        where: { id: returnId },
        include: {
          items: { include: { orderItem: true } },
          history: { orderBy: { createdAt: 'asc' } },
          order: { select: { id: true, orderCode: true, status: true, paymentId: true } },
          shop: { select: { id: true, name: true, slug: true } },
        },
      });
    });

    return serializeReturn(created as ReturnRow);
  }

  async getMyReturn(userId: string, returnId: string): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    if (ret.userId !== userId) throw new NotFoundException('Return not found');
    return serializeReturn(ret);
  }

  async listMyReturns(
    userId: string,
    opts: { status?: string; page?: number; limit?: number } = {},
  ): Promise<{ data: SerializedReturn[]; meta: { page: number; limit: number; total: number; totalPages: number } }> {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 20));
    const where: Prisma.ReturnWhereInput = { userId, ...(opts.status != null ? { status: opts.status as never } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.return.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          items: { include: { orderItem: true } },
          shop: { select: { id: true, name: true, slug: true } },
          refund: true,
        },
      }),
      this.prisma.return.count({ where }),
    ]);
    return {
      data: rows.map((r) => serializeReturn(r as unknown as ReturnRow)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async cancelMyReturn(userId: string, returnId: string): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    if (ret.userId !== userId) throw new NotFoundException('Return not found');
    requireValidTransition(ret.status, 'CANCELLED');
    await this.transition(returnId, ret.status, 'CANCELLED', userId);
    return serializeReturn(await this.loadReturn(returnId));
  }

  // ── Seller ──────────────────────────────────────────────────────────
  async listShopReturns(
    shopId: string,
    opts: { status?: string; page?: number; limit?: number } = {},
  ): Promise<{ data: SerializedReturn[]; meta: { page: number; limit: number; total: number; totalPages: number } }> {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 20));
    const where: Prisma.ReturnWhereInput = { shopId, ...(opts.status != null ? { status: opts.status as never } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.return.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          items: { include: { orderItem: true } },
          order: { select: { id: true, orderCode: true, status: true, paymentId: true } },
          user: { select: { id: true, fullName: true, email: true } },
          refund: true,
        },
      }),
      this.prisma.return.count({ where }),
    ]);
    return {
      data: rows.map((r) => serializeReturn(r as unknown as ReturnRow)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getShopReturn(shopId: string, returnId: string): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    if (ret.shopId !== shopId) throw new ForbiddenException('Return does not belong to your shop');
    return serializeReturn(ret);
  }

  async approveReturn(shopId: string, returnId: string, actorId: string): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    if (ret.shopId !== shopId) throw new ForbiddenException('Return does not belong to your shop');
    requireValidTransition(ret.status, 'APPROVED');
    await this.transition(returnId, ret.status, 'APPROVED', actorId);
    return serializeReturn(await this.loadReturn(returnId));
  }

  async rejectReturn(shopId: string, returnId: string, actorId: string): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    if (ret.shopId !== shopId) throw new ForbiddenException('Return does not belong to your shop');
    requireValidTransition(ret.status, 'REJECTED');
    await this.transition(returnId, ret.status, 'REJECTED', actorId);
    return serializeReturn(await this.loadReturn(returnId));
  }

  async markReceived(shopId: string, returnId: string, actorId: string): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    if (ret.shopId !== shopId) throw new ForbiddenException('Return does not belong to your shop');
    requireValidTransition(ret.status, 'RECEIVED');
    await this.transition(returnId, ret.status, 'RECEIVED', actorId);
    return serializeReturn(await this.loadReturn(returnId));
  }

  // ── Admin ───────────────────────────────────────────────────────────
  async listAdminReturns(
    opts: { status?: string; shopId?: string; page?: number; limit?: number } = {},
  ): Promise<{ data: SerializedReturn[]; meta: { page: number; limit: number; total: number; totalPages: number } }> {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 20));
    const where: Prisma.ReturnWhereInput = {
      ...(opts.status != null ? { status: opts.status as never } : {}),
      ...(opts.shopId != null ? { shopId: opts.shopId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.return.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          items: { include: { orderItem: true } },
          order: { select: { id: true, orderCode: true, status: true, paymentId: true } },
          shop: { select: { id: true, name: true, slug: true } },
          user: { select: { id: true, fullName: true, email: true } },
          refund: true,
        },
      }),
      this.prisma.return.count({ where }),
    ]);
    return {
      data: rows.map((r) => serializeReturn(r as unknown as ReturnRow)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getAdminReturn(returnId: string): Promise<SerializedReturn> {
    return serializeReturn(await this.loadReturn(returnId));
  }

  async completeReturn(returnId: string, actorId: string): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    requireValidTransition(ret.status, 'COMPLETED');

    const existingRefund = await this.prisma.refund.findUnique({ where: { returnId } });
    if (existingRefund != null) {
      if (ret.status !== 'COMPLETED') {
        await this.transition(returnId, ret.status, 'COMPLETED', actorId);
      }
      return serializeReturn(await this.loadReturn(returnId));
    }

    const full = await this.prisma.return.findUnique({
      where: { id: returnId },
      include: { items: { include: { orderItem: true } }, order: true },
    });
    if (full == null) throw new NotFoundException('Return not found');

    const order = full.order;
    let refundAmount = new Prisma.Decimal(0);
    for (const ri of full.items) {
      const unitPrice = new Prisma.Decimal(ri.orderItem.unitPrice);
      refundAmount = refundAmount.add(unitPrice.mul(ri.quantity));
    }

    await this.prisma.$transaction(async (tx) => {
      const refundId = newId();
      await tx.refund.create({
        data: {
          id: refundId,
          returnId,
          orderId: order.id,
          paymentId: order.paymentId,
          amount: refundAmount,
          status: 'COMPLETED',
          processedAt: new Date(),
        },
      });

      try {
        await tx.financialTransaction.create({
          data: {
            id: newId(),
            paymentId: order.paymentId,
            orderId: order.id,
            type: 'REFUND',
            amount: refundAmount,
            status: 'COMPLETED',
            reference: refundId,
          },
        });
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) {
          throw e;
        }
      }

      for (const ri of full.items) {
        const productId = ri.orderItem.productId;
        const inv = await tx.inventory.findUnique({ where: { productId } });
        if (inv != null) {
          await tx.inventory.update({
            where: { productId },
            data: { quantity: { increment: ri.quantity } },
          });
        }
      }

      await tx.return.update({ where: { id: returnId }, data: { status: 'COMPLETED' } });
      await tx.returnStatusHistory.create({
        data: {
          id: newId(),
          returnId,
          fromStatus: ret.status as 'REQUESTED',
          toStatus: 'COMPLETED',
          changedByUserId: actorId,
        },
      });
    });

    return serializeReturn(await this.loadReturn(returnId));
  }

  // ── Helpers ─────────────────────────────────────────────────────────
  private async loadReturn(returnId: string): Promise<ReturnRow> {
    const ret = await this.prisma.return.findUnique({
      where: { id: returnId },
      include: {
        items: { include: { orderItem: true } },
        history: { orderBy: { createdAt: 'asc' } },
        order: { select: { id: true, orderCode: true, status: true, paymentId: true } },
        shop: { select: { id: true, name: true, slug: true } },
        user: { select: { id: true, fullName: true, email: true } },
        refund: true,
      },
    });
    if (ret == null) throw new NotFoundException('Return not found');
    return ret as ReturnRow;
  }

  private async transition(
    returnId: string,
    from: string,
    to: string,
    actorId: string,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.return.update({ where: { id: returnId }, data: { status: to as never } }),
      this.prisma.returnStatusHistory.create({
        data: {
          id: newId(),
          returnId,
          fromStatus: from as never,
          toStatus: to as never,
          changedByUserId: actorId,
        },
      }),
    ]);
  }
}
