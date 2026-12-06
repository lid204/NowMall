import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { UserEventsPublisher } from '../user-events/user-events.publisher.js';
import { WalletsService } from '../wallets/wallets.service.js';
import {
  EFFECTIVE_RETURN_STATUSES,
  OPEN_RETURN_STATUSES,
} from './return-policy.js';
import type { CreateReturnDto, SubmitReturnShipmentDto } from './dto/return.dto.js';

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

type ReturnDestinationSource = {
  returnAddress?: string | null;
  returnPhone?: string | null;
  owner?: {
    addresses?: Array<{
      streetAddress: string;
      ward: string;
      district: string;
      province: string;
      phoneNumber: string;
    }>;
  } | null;
};

type SerializedShop = {
  id: string;
  name: string;
  slug: string;
  /** Canonical fallback destination for legacy return snapshots. */
  address: string | null;
  phone: string | null;
};

type SerializedReturn = {
  id: string;
  userId: string;
  orderId: string;
  shopId: string;
  reason: string;
  status: string;
  evidenceUrls?: string[] | null;
  returnCarrierName?: string | null;
  returnTrackingCode?: string | null;
  returnAddressSnapshot?: unknown;
  createdAt: Date;
  updatedAt: Date;
  items?: SerializedReturnItem[];
  history?: SerializedReturnHistory[];
  order?: { id: string; orderCode: string; status: string } | null;
  shop?: SerializedShop | null;
  user?: { id: string; fullName: string; email: string } | null;
  refund?: { id: string; amount: string; holdDebited: string; status: string } | null;
};

type ReturnRow = {
  id: string;
  userId: string;
  orderId: string;
  shopId: string;
  reason: string;
  status: string;
  evidenceUrls?: Prisma.JsonValue | null;
  returnCarrierName?: string | null;
  returnTrackingCode?: string | null;
  returnAddressSnapshot?: Prisma.JsonValue | null;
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
  shop?: {
    id: string;
    name: string;
    slug: string;
    returnAddress?: string | null;
    returnPhone?: string | null;
    owner?: ReturnDestinationSource['owner'];
  } | null;
  user?: { id: string; fullName: string; email: string } | null;
  refund?: {
    id: string;
    amount: Prisma.Decimal | string | number;
    holdDebited?: Prisma.Decimal | string | number | null;
    status: string;
  } | null;
};

// Return window: a DELIVERED order can be returned for 3 days, then it is
// auto-completed and the escrowed funds are released to the seller.
const RETURN_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
// Marker prefix for admin-created dispute returns (idempotency key).
const FORCE_REFUND_PREFIX = 'FORCE_REFUND: ';
// Backwards-compatible export for callers that still import the old name.
export const BLOCKING_RETURN_STATUSES = OPEN_RETURN_STATUSES;

const VALID_TRANSITIONS: Record<string, string[]> = {
  REQUESTED: ['APPROVED', 'REJECTED', 'CANCELLED'],
  // RETURNING is the new flow (buyer ships back); RECEIVED stays valid for
  // legacy rows created before the shipment step existed.
  APPROVED: ['RETURNING', 'RECEIVED', 'CANCELLED'],
  RETURNING: ['RETURNED'],
  RETURNED: ['REFUNDED'],
  RECEIVED: ['REFUNDING', 'COMPLETED'],
  REFUNDING: ['COMPLETED'],
  REJECTED: [],
  CANCELLED: [],
  REFUNDED: [],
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

function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

/**
 * Canonical fallback destination for a shop, used when an older return's
 * snapshot was stored before the shop configured its return details (or the
 * snapshot is null). Priority: configured return address/phone → the shop
 * owner's default saved address/phone. Returns nulls when the shop truly has
 * no usable destination — the buyer UI must then block shipping instead of
 * inventing an address.
 */
function resolveShopDestination(shop: ReturnDestinationSource | null | undefined): { address: string | null; phone: string | null } {
  const configuredAddress = nonEmpty(shop?.returnAddress);
  const configuredPhone = nonEmpty(shop?.returnPhone);
  const ownerDefault = shop?.owner?.addresses?.find((a) => a.streetAddress != null) ?? null;
  const fallbackAddress =
    ownerDefault != null
      ? nonEmpty(
          [ownerDefault.streetAddress, ownerDefault.ward, ownerDefault.district, ownerDefault.province]
            .filter((part): part is string => nonEmpty(part) != null)
            .join(', '),
        )
      : null;
  return {
    address: configuredAddress ?? fallbackAddress,
    phone: configuredPhone ?? nonEmpty(ownerDefault?.phoneNumber),
  };
}

function serializeReturn(r: ReturnRow): SerializedReturn {
  const base: SerializedReturn = {
    id: r.id,
    userId: r.userId,
    orderId: r.orderId,
    shopId: r.shopId,
    reason: r.reason,
    status: r.status,
    evidenceUrls: Array.isArray(r.evidenceUrls) ? (r.evidenceUrls as string[]) : null,
    returnCarrierName: r.returnCarrierName ?? null,
    returnTrackingCode: r.returnTrackingCode ?? null,
    returnAddressSnapshot: r.returnAddressSnapshot ?? null,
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
  if (r.shop) {
    const destination = resolveShopDestination(r.shop);
    base.shop = {
      id: r.shop.id,
      name: r.shop.name,
      slug: r.shop.slug,
      address: destination.address,
      phone: destination.phone,
    };
  }
  if (r.user) base.user = r.user;
  if (r.refund) {
    base.refund = {
      id: r.refund.id,
      amount: new Prisma.Decimal(r.refund.amount).toFixed(2),
      holdDebited: new Prisma.Decimal(r.refund.holdDebited ?? 0).toFixed(2),
      status: r.refund.status,
    };
  }
  return base;
}

@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly wallets: WalletsService,
    private readonly notifications: NotificationsService,
    private readonly userEvents: UserEventsPublisher,
  ) {}

  async createReturn(userId: string, dto: CreateReturnDto): Promise<SerializedReturn> {
    const orderId = dto.orderId.trim();
    const reason = dto.reason.trim();
    if (!orderId || !reason) throw new BadRequestException('orderId and reason are required');
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('At least one return item is required');
    }
    const evidenceUrls = (dto.evidenceUrls ?? [])
      .map((u) => u.trim())
      .filter((u) => u.length > 0)
      .slice(0, 5);

    const returnId = newId();
    const created = await this.prisma.$transaction(async (tx) => {
      // Row lock on the order serializes this request against auto-complete
      // and refund execution: while we validate, no other flow can move the
      // order status or the escrowed funds.
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          items: true,
          shop: { select: { ownerId: true } },
        },
      });
      if (order == null || order.userId !== userId) throw new NotFoundException('Order not found');
      // Returns are only possible while the order is DELIVERED — a COMPLETED
      // order has already released the escrowed funds to the seller.
      if (order.status !== 'DELIVERED') {
        throw new BadRequestException(
          'Chỉ đơn hàng ở trạng thái DELIVERED mới có thể yêu cầu trả hàng',
        );
      }

      // The 3-day window runs from the immutable delivery timestamp (legacy
      // rows delivered before the field existed fall back to updatedAt).
      const deliveredAt = order.deliveredAt ?? order.updatedAt;
      const ageMs = Date.now() - new Date(deliveredAt).getTime();
      if (ageMs > RETURN_WINDOW_MS) {
        throw new BadRequestException('Return window has expired (3 days after delivery)');
      }

      const active = await tx.return.findFirst({
        where: { orderId, status: { in: [...OPEN_RETURN_STATUSES] } },
      });
      if (active != null) {
        throw new ConflictException('An active return already exists for this order');
      }

      const orderItemMap = new Map(order.items.map((i) => [i.id, i]));
      const ids = dto.items.map((i) => i.orderItemId);
      if (new Set(ids).size !== ids.length) {
        throw new BadRequestException('Duplicate order items in return request');
      }

      const priorReturns = await tx.return.findMany({
        where: {
          orderId,
          status: { in: [...EFFECTIVE_RETURN_STATUSES] },
        },
        select: {
          items: { select: { orderItemId: true, quantity: true } },
        },
      });
      const returnedByItem = new Map<string, number>();
      for (const prior of priorReturns) {
        for (const item of prior.items) {
          returnedByItem.set(
            item.orderItemId,
            (returnedByItem.get(item.orderItemId) ?? 0) + item.quantity,
          );
        }
      }

      for (const ri of dto.items) {
        const oi = orderItemMap.get(ri.orderItemId);
        if (oi == null) throw new BadRequestException(`Order item ${ri.orderItemId} not found in order`);
        const remaining = oi.quantity - (returnedByItem.get(ri.orderItemId) ?? 0);
        if (ri.quantity <= 0 || ri.quantity > remaining) {
          throw new BadRequestException(
            `Số lượng trả hàng vượt quá số lượng còn lại của sản phẩm ${ri.orderItemId}`,
          );
        }
      }

      await tx.return.create({
        data: {
          id: returnId,
          userId,
          orderId,
          shopId: order.shopId,
          reason,
          status: 'REQUESTED',
          ...(evidenceUrls.length > 0 ? { evidenceUrls } : {}),
        },
      });
      for (const ri of dto.items) {
        await tx.returnItem.create({
          data: { id: newId(), returnId, orderItemId: ri.orderItemId, quantity: ri.quantity },
        });
      }
      await tx.returnStatusHistory.create({
        data: { id: newId(), returnId, fromStatus: null, toStatus: 'REQUESTED', changedByUserId: userId },
      });
      const notification = await this.notifications.createOrderNotification(
        order.shop.ownerId,
        `Yêu cầu trả hàng cho đơn ${order.orderCode}`,
        'Khách hàng vừa tạo một yêu cầu trả hàng mới.',
        `/seller/returns?returnId=${returnId}`,
        tx,
      );
      return {
        row: await tx.return.findUnique({
          where: { id: returnId },
          include: {
            items: { include: { orderItem: true } },
            history: { orderBy: { createdAt: 'asc' } },
            order: { select: { id: true, orderCode: true, status: true, paymentId: true } },
            shop: { select: { id: true, name: true, slug: true } },
          },
        }),
        recipientId: order.shop.ownerId,
        notification,
      };
    });

    this.publishNotification(created.recipientId, created.notification);
    return serializeReturn(created.row as ReturnRow);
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
    const notification = await this.prisma.$transaction(async (tx) => {
      await tx.return.update({ where: { id: returnId }, data: { status: 'CANCELLED' } });
      await tx.returnStatusHistory.create({
        data: {
          id: newId(),
          returnId,
          fromStatus: ret.status as never,
          toStatus: 'CANCELLED',
          changedByUserId: userId,
        },
      });
      const shop = await tx.shop.findUnique({
        where: { id: ret.shopId },
        select: { ownerId: true },
      });
      if (shop == null) throw new NotFoundException('Shop not found');
      const row = await this.notifications.createOrderNotification(
        shop.ownerId,
        `Yêu cầu trả hàng ${returnId} đã hủy`,
        'Khách hàng đã hủy yêu cầu trả hàng.',
        `/seller/returns?returnId=${returnId}`,
        tx,
      );
      return { recipientId: shop.ownerId, row };
    });
    this.publishNotification(notification.recipientId, notification.row);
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

    // Capture the current shop return destination once. Later shop-settings
    // edits must not change the address already shown to this buyer. If the
    // shop has not configured a return address, fall back to the owner's
    // default saved address so the buyer always gets a real destination.
    const shop = await this.prisma.shop.findUnique({
      where: { id: shopId },
      select: {
        returnAddress: true,
        returnPhone: true,
        owner: {
          select: {
            addresses: {
              orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
              take: 1,
              select: {
                streetAddress: true,
                ward: true,
                district: true,
                province: true,
                phoneNumber: true,
              },
            },
          },
        },
      },
    });
    const destination = resolveShopDestination(shop);
    if (destination.address == null) {
      throw new BadRequestException(
        'Shop chưa cấu hình địa chỉ nhận hàng trả và không có địa chỉ mặc định nào để dùng. Vui lòng cập nhật cài đặt shop trước khi duyệt.',
      );
    }
    await this.prisma.$transaction([
      this.prisma.return.update({
        where: { id: returnId },
        data: {
          status: 'APPROVED',
          returnAddressSnapshot: {
            address: destination.address,
            phone: destination.phone,
          },
        },
      }),
      this.prisma.returnStatusHistory.create({
        data: { id: newId(), returnId, fromStatus: ret.status as 'REQUESTED', toStatus: 'APPROVED', changedByUserId: actorId },
      }),
    ]);
    return serializeReturn(await this.loadReturn(returnId));
  }

  async rejectReturn(shopId: string, returnId: string, actorId: string): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    if (ret.shopId !== shopId) throw new ForbiddenException('Return does not belong to your shop');
    requireValidTransition(ret.status, 'REJECTED');
    const notification = await this.transitionWithBuyerNotification(
      ret,
      'REJECTED',
      actorId,
      'Yêu cầu trả hàng bị từ chối',
      'Shop đã từ chối yêu cầu trả hàng của bạn.',
    );
    this.publishNotification(ret.userId, notification);
    return serializeReturn(await this.loadReturn(returnId));
  }

  async cancelShopReturn(shopId: string, returnId: string, actorId: string): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    if (ret.shopId !== shopId) throw new ForbiddenException('Return does not belong to your shop');
    requireValidTransition(ret.status, 'CANCELLED');
    const notification = await this.transitionWithBuyerNotification(
      ret,
      'CANCELLED',
      actorId,
      'Yêu cầu trả hàng đã bị hủy',
      'Shop đã hủy yêu cầu trả hàng của bạn.',
    );
    this.publishNotification(ret.userId, notification);
    return serializeReturn(await this.loadReturn(returnId));
  }

  async submitShipment(userId: string, returnId: string, dto: SubmitReturnShipmentDto): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    if (ret.userId !== userId) throw new NotFoundException('Return not found');
    requireValidTransition(ret.status, 'RETURNING');
    const carrierName = dto.carrierName.trim();
    const trackingCode = dto.trackingCode.trim();
    if (!carrierName || !trackingCode) throw new BadRequestException('carrierName and trackingCode are required');
    const notification = await this.prisma.$transaction(async (tx) => {
      await tx.return.update({
        where: { id: returnId },
        data: { status: 'RETURNING', returnCarrierName: carrierName, returnTrackingCode: trackingCode },
      });
      await tx.returnStatusHistory.create({
        data: { id: newId(), returnId, fromStatus: 'APPROVED', toStatus: 'RETURNING', changedByUserId: userId },
      });
      const shop = await tx.shop.findUnique({
        where: { id: ret.shopId },
        select: { ownerId: true },
      });
      if (shop == null) throw new NotFoundException('Shop not found');
      const row = await this.notifications.createOrderNotification(
        shop.ownerId,
        `Khách đã gửi hàng trả ${returnId}`,
        `${carrierName} · ${trackingCode}`,
        `/seller/returns?returnId=${returnId}`,
        tx,
      );
      return { recipientId: shop.ownerId, row };
    });
    this.publishNotification(notification.recipientId, notification.row);
    return serializeReturn(await this.loadReturn(returnId));
  }

  async confirmReceived(shopId: string, returnId: string, actorId: string): Promise<SerializedReturn> {
    const ret = await this.loadReturn(returnId);
    if (ret.shopId !== shopId) throw new ForbiddenException('Return does not belong to your shop');
    requireValidTransition(ret.status, 'RETURNED');

    await this.prisma.$transaction(async (tx) => {
      // Same order lock used by completion/createReturn.
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${ret.orderId} FOR UPDATE`;
      const current = await tx.return.findUnique({ where: { id: returnId }, select: { status: true } });
      if (current?.status !== 'RETURNING') throw new ConflictException('Return status changed concurrently — retry');
      await tx.return.update({ where: { id: returnId }, data: { status: 'RETURNED' } });
      await tx.returnStatusHistory.create({
        data: { id: newId(), returnId, fromStatus: 'RETURNING', toStatus: 'RETURNED', changedByUserId: actorId },
      });
      await this.executeReturnRefund(returnId, tx);
      await tx.returnStatusHistory.create({
        data: { id: newId(), returnId, fromStatus: 'RETURNED', toStatus: 'REFUNDED', changedByUserId: actorId },
      });
      await tx.return.update({ where: { id: returnId }, data: { status: 'REFUNDED' } });
    });
    return serializeReturn(await this.loadReturn(returnId));
  }

  /** Seller's legacy endpoint remains available for old UI/clients. */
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

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${ret.orderId} FOR UPDATE`;
      await this.executeReturnRefund(returnId, tx);
      const current = await tx.return.findUnique({ where: { id: returnId }, select: { status: true } });
      if (current?.status !== 'COMPLETED') {
        await tx.return.update({ where: { id: returnId }, data: { status: 'COMPLETED' } });
        await tx.returnStatusHistory.create({
          data: { id: newId(), returnId, fromStatus: current?.status as 'RECEIVED', toStatus: 'COMPLETED', changedByUserId: actorId },
        });
      }
    });
    return serializeReturn(await this.loadReturn(returnId));
  }

  /**
   * Create the accounting refund and restore inventory exactly once.
   * Must run inside a transaction that already holds the parent Order row.
   * The provider integration is deliberately not faked: this records the
   * internal refund and seller hold debit; an external VNPAY refund remains a
   * separate provider operation.
   */
  private async executeReturnRefund(
    returnId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const full = await tx.return.findUnique({
      where: { id: returnId },
      include: { items: { include: { orderItem: true } }, order: true },
    });
    if (full == null) throw new NotFoundException('Return not found');
    if (full.items.length === 0) throw new BadRequestException('Return has no items');

    const existing = await tx.refund.findUnique({ where: { returnId } });
    if (existing != null) return;

    let refundAmount = new Prisma.Decimal(0);
    for (const ri of full.items) {
      refundAmount = refundAmount.add(new Prisma.Decimal(ri.orderItem.unitPrice).mul(ri.quantity));
    }
    if (!refundAmount.gt(0)) throw new BadRequestException('Refund amount must be positive');

    // Seller's net share of a returned line. This avoids debiting the seller
    // for platform-funded amounts while keeping Decimal arithmetic exact to
    // cents. If a legacy order has no productAmount, cap at refundAmount.
    const settlement = await tx.sellerSettlement.findUnique({
      where: { orderId: full.orderId },
      select: { sellerAmount: true, grossAmount: true },
    });
    const gross = settlement?.grossAmount ?? refundAmount;
    const sellerNet = settlement?.sellerAmount ?? refundAmount;
    const sellerDebitTarget = gross.gt(0)
      ? refundAmount.mul(sellerNet).div(gross).toDecimalPlaces(2)
      : refundAmount;
    const holdDebited = await this.wallets.debitOrderHold(full.shopId, sellerDebitTarget, tx);

    const refundId = newId();
    await tx.refund.create({
      data: {
        id: refundId,
        returnId,
        orderId: full.orderId,
        paymentId: full.order.paymentId,
        amount: refundAmount,
        holdDebited,
        status: 'COMPLETED',
        processedAt: new Date(),
      },
    });

    // FinancialTransaction has a legacy unique key per payment/order/type.
    // Keep the first REFUND ledger row idempotent; Refund rows retain the
    // complete per-return audit trail and holdDebited is cumulative.
    try {
      await tx.financialTransaction.create({
        data: {
          id: newId(),
          paymentId: full.order.paymentId,
          orderId: full.orderId,
          type: 'REFUND',
          amount: refundAmount,
          status: 'COMPLETED',
          reference: refundId,
        },
      });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
    }

    for (const ri of full.items) {
      await tx.inventory.updateMany({
        where: { productId: ri.orderItem.productId },
        data: { quantity: { increment: ri.quantity } },
      });
    }
  }

  // ── Helpers ─────────────────────────────────────────────────────────
  /**
   * Admin force refund for disputes. Creates a synthetic dispute return
   * (Refund rows require a parent Return), refunds every item in full,
   * debits the seller's escrow hold, restores inventory and cancels the
   * order — all in one transaction.
   *
   * Idempotent: a second call for the same order returns the dispute return
   * created by the first one. Orders that already released their escrow
   * (COMPLETED) or were cancelled are rejected.
   */
  async adminForceRefund(orderId: string, reason: string, actorId: string): Promise<SerializedReturn> {
    const trimmed = reason.trim();
    if (!trimmed) throw new BadRequestException('reason is required');

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (order == null) throw new NotFoundException('Order not found');

    // Check the audit marker before terminal status guards. A successful force
    // refund deliberately leaves the order CANCELLED, so repeat calls must
    // return that same synthetic return rather than fail as "already cancelled".
    const existing = await this.prisma.return.findFirst({
      where: { orderId, reason: { startsWith: FORCE_REFUND_PREFIX } },
    });
    if (existing != null) return serializeReturn(await this.loadReturn(existing.id));

    if (order.status === 'CANCELLED') {
      throw new ConflictException('Order is already cancelled');
    }
    if (order.status === 'COMPLETED') {
      throw new ConflictException('Order is already completed — escrow has been released');
    }

    const active = await this.prisma.return.findFirst({
      where: { orderId, status: { in: [...BLOCKING_RETURN_STATUSES] } },
    });
    if (active != null) {
      throw new ConflictException(
        'Order has an active return request — resolve it through the return flow instead',
      );
    }

    const returnId = newId();
    const resultingReturnId = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;

      // Re-check after acquiring the order lock. Two concurrent force-refund
      // requests can both pass the optimistic checks above; after the first
      // commits, the second must converge on its synthetic return rather than
      // fail on the CANCELLED status or create another refund.
      const existingAfterLock = await tx.return.findFirst({
        where: { orderId, reason: { startsWith: FORCE_REFUND_PREFIX } },
        select: { id: true },
      });
      if (existingAfterLock != null) return existingAfterLock.id;

      const current = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
      if (current == null) throw new NotFoundException('Order not found');
      if (current.status === 'CANCELLED' || current.status === 'COMPLETED') {
        throw new ConflictException('Order status changed concurrently — retry');
      }

      // An ordinary return may also have been created while this request was
      // waiting for the lock. It must win instead of being bypassed.
      const activeAfterLock = await tx.return.findFirst({
        where: { orderId, status: { in: [...BLOCKING_RETURN_STATUSES] } },
        select: { id: true },
      });
      if (activeAfterLock != null) {
        throw new ConflictException(
          'Order has an active return request — resolve it through the return flow instead',
        );
      }

      // Dispute return covering every item at full quantity.
      await tx.return.create({
        data: {
          id: returnId,
          userId: order.userId,
          orderId,
          shopId: order.shopId,
          reason: `${FORCE_REFUND_PREFIX}${trimmed}`,
          status: 'REQUESTED',
        },
      });
      for (const item of order.items) {
        await tx.returnItem.create({
          data: { id: newId(), returnId, orderItemId: item.id, quantity: item.quantity },
        });
      }
      await tx.returnStatusHistory.create({
        data: { id: newId(), returnId, fromStatus: null, toStatus: 'REQUESTED', changedByUserId: actorId },
      });

      // Refund + hold debit + restock (shared executor).
      await this.executeReturnRefund(returnId, tx);
      await tx.returnStatusHistory.create({
        data: { id: newId(), returnId, fromStatus: 'REQUESTED', toStatus: 'REFUNDED', changedByUserId: actorId },
      });
      await tx.return.update({ where: { id: returnId }, data: { status: 'REFUNDED' } });

      // A fully refunded order must not auto-complete later (that would
      // release the remaining escrow a second time for a refunded order).
      await tx.order.updateMany({
        where: { id: orderId, status: current.status },
        data: { status: 'CANCELLED' },
      });
      await tx.orderStatusHistory.create({
        data: {
          id: newId(),
          orderId,
          fromStatus: current.status,
          toStatus: 'CANCELLED',
          changedByUserId: actorId,
        },
      });
      return returnId;
    });

    return serializeReturn(await this.loadReturn(resultingReturnId));
  }

  private async transitionWithBuyerNotification(
    ret: ReturnRow,
    to: 'REJECTED' | 'CANCELLED',
    actorId: string,
    title: string,
    message: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.return.update({
        where: { id: ret.id },
        data: { status: to },
      });
      await tx.returnStatusHistory.create({
        data: {
          id: newId(),
          returnId: ret.id,
          fromStatus: ret.status as never,
          toStatus: to,
          changedByUserId: actorId,
        },
      });
      return this.notifications.createOrderNotification(
        ret.userId,
        title,
        message,
        `/returns/${ret.id}`,
        tx,
      );
    });
  }

  private publishNotification(
    userId: string,
    notification: { id: string; type: import('@prisma/client').NotificationType; link: string; createdAt?: Date },
  ): void {
    this.userEvents.publishNotificationCreated(
      userId,
      this.userEvents.notificationEvent(notification),
    );
  }

  private async loadReturn(returnId: string): Promise<ReturnRow> {
    const ret = await this.prisma.return.findUnique({
      where: { id: returnId },
      include: {
        items: { include: { orderItem: true } },
        history: { orderBy: { createdAt: 'asc' } },
        order: { select: { id: true, orderCode: true, status: true, paymentId: true } },
        shop: {
          select: {
            id: true,
            name: true,
            slug: true,
            returnAddress: true,
            returnPhone: true,
            owner: {
              select: {
                addresses: {
                  orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
                  take: 1,
                  select: {
                    streetAddress: true,
                    ward: true,
                    district: true,
                    province: true,
                    phoneNumber: true,
                  },
                },
              },
            },
          },
        },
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
