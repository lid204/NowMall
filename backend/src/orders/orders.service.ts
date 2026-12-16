import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { OrderStatus } from '@prisma/client';
import { Prisma, PrismaClient } from '@prisma/client';
import { serializeDecimal } from '../common/serializers.js';
import { calculateProductPricing } from '../products/product-pricing.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  classifyEscrowReference,
  type OrderEscrowStatus,
  WalletsService,
} from '../wallets/wallets.service.js';
import type { AddressSnapshot } from '../addresses/addresses.service.js';
import { FinanceService } from '../finance/finance.service.js';
import { FeeService } from '../finance/fee.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ShippingService } from '../shipping/shipping.service.js';
import { UserEventsPublisher } from '../user-events/user-events.publisher.js';
import {
  EFFECTIVE_RETURN_STATUSES,
  OPEN_RETURN_STATUSES,
} from '../returns/return-policy.js';
import {
  assertEstimatedDeliveryAfterPacked,
  parseEstimatedDelivery,
} from './estimated-delivery.js';

// ── Status transition state machine ───────────────────────────────────
const VALID_TRANSITIONS: Record<string, OrderStatus[]> = {
  PREPARING: ['PACKED', 'CANCELLED'],
  PACKED:    ['SHIPPING'],
  SHIPPING:  ['ARRIVED'],
  ARRIVED:   ['DELIVERED'],
  // Escrow release point: the only way out of DELIVERED is completion.
  DELIVERED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

function requireValidTransition(from: OrderStatus | null, to: OrderStatus): void {
  if (to !== 'PREPARING' && from == null) {
    throw new BadRequestException(`Cannot transition from null to ${to}`);
  }
  const allowed = VALID_TRANSITIONS[from ?? 'PREPARING'] ?? [];
  if (!allowed.includes(to)) {
    throw new BadRequestException(`Invalid status transition: ${from ?? 'null'} → ${to}`);
  }
}

// ── Types ─────────────────────────────────────────────────────────────
type SnapshotItem = {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  shopId: string;
};

type SnapshotShop = {
  shopId: string;
  shopName: string;
  subtotal: string;
  itemIds: string[];
  sellerDiscount?: string;
  shippingFee?: string;
  shippingDiscount?: string;
  customerPaid?: string;
};

type SnapshotShopGroup = {
  items: SnapshotItem[];
  subtotal: string;
  shopMeta: SnapshotShop;
};

type PaymentSnapshot = {
  items: SnapshotItem[];
  shops: SnapshotShop[];
  total: string;
  // Phase 7 finance fields (stored at Payment creation time from CheckoutService)
  productAmount?: string;
  sellerDiscountAmount?: string;
  adminDiscountAmount?: string;
  shippingFee?: string;
  shippingDiscountAmount?: string;
  customerPaidAmount?: string;
  distanceKm?: number | null;
  freeship?: boolean;
  promotionCode?: string | null;
  // Immutable address captured at payment creation time. The order never
  // re-reads the live address book, so later address edits cannot change a
  // placed order.
  shippingAddress?: AddressSnapshot | null;
};

type OrderTracking = {
  carrierName?: string;
  trackingCode?: string;
  estimatedDelivery?: string | Date | null;
};

type SerializedOrder = {
  id: string;
  orderCode: string;
  userId: string;
  shopId: string;
  paymentId: string;
  checkoutGroupId: string;
  status: OrderStatus;
  subtotal: string;
  totalAmount: string;
  shippingAddressSnapshot: unknown;
  carrierName: string | null;
  trackingCode: string | null;
  estimatedDelivery: Date | null;
  packedAt: Date | null;
  productAmount: string | null;
  sellerDiscountAmount: string | null;
  adminDiscountAmount: string | null;
  shippingFee: string | null;
  shippingDiscountAmount: string | null;
  customerPaidAmount: string | null;
  distanceKm: number | null;
  createdAt: Date;
  updatedAt: Date;
  items?: SerializedOrderItem[];
  statusHistory?: SerializedStatusHistory[];
  returnPolicy?: SerializedReturnPolicy;
  shop?: { id: string; name: string; slug: string } | null;
  user?: { id: string; fullName: string; email: string } | null;
  payment?: {
    id: string;
    status: string;
    paymentMethod: string;
    amount: string;
    createdAt: Date;
  } | null;
  /** Per-order escrow state (seller detail only) — see WalletsService.classifyEscrowReference. */
  escrowStatus?: OrderEscrowStatus;
  /** True only when the current repair request moved money into holdBalance. */
  escrowCreditedNow?: boolean;
};

type SerializedOrderItem = {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  unitPrice: string;
  quantity: number;
  returnedQuantity: number;
  returnableQuantity: number;
  subtotal: string;
  createdAt: Date;
};

type SerializedReturnPolicy = {
  hasOpenReturn: boolean;
  hasEffectiveReturn: boolean;
  openReturnId: string | null;
  canCreateReturn: boolean;
  canComplete: boolean;
  createReturnReason: string | null;
  completeReason: string | null;
};

type SerializedStatusHistory = {
  id: string;
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedByUserId: string | null;
  createdAt: Date;
};

type OrderWithRelations = Prisma.OrderGetPayload<{
  include: {
    items: true;
    statusHistory: { orderBy: { createdAt: 'asc' } };
    shop: { select: { id: true; name: true; slug: true } };
    user: { select: { id: true; fullName: true; email: true } };
    payment: { select: { id: true; status: true; paymentMethod: true; amount: true; createdAt: true } };
    returns: {
      include: { items: { select: { orderItemId: true; quantity: true } } };
      orderBy: { createdAt: 'desc' };
    };
  };
}>;

type OrderRow = Prisma.OrderGetPayload<Record<string, never>>;

function safeDecimal(v: unknown): string | null {
  if (v == null) return null;
  return serializeDecimal(v as Prisma.Decimal | string | number);
}

function serializeOrder(o: OrderRow | OrderWithRelations): SerializedOrder {
  const base: SerializedOrder = {
    id: o.id,
    orderCode: o.orderCode,
    userId: o.userId,
    shopId: o.shopId,
    paymentId: o.paymentId,
    checkoutGroupId: o.checkoutGroupId,
    status: o.status,
    subtotal: serializeDecimal(o.subtotal),
    totalAmount: serializeDecimal(o.totalAmount),
    shippingAddressSnapshot: o.shippingAddressSnapshot,
    carrierName: o.carrierName ?? null,
    trackingCode: o.trackingCode ?? null,
    estimatedDelivery: o.estimatedDelivery ?? null,
    packedAt:
      'statusHistory' in o && Array.isArray(o.statusHistory)
        ? ((o.statusHistory as unknown as SerializedStatusHistory[])
            .filter((history) => history.toStatus === 'PACKED')
            .at(-1)?.createdAt ?? null)
        : null,
    productAmount: safeDecimal((o as Record<string, unknown>).productAmount),
    sellerDiscountAmount: safeDecimal((o as Record<string, unknown>).sellerDiscountAmount),
    adminDiscountAmount: safeDecimal((o as Record<string, unknown>).adminDiscountAmount),
    shippingFee: safeDecimal((o as Record<string, unknown>).shippingFee),
    shippingDiscountAmount: safeDecimal((o as Record<string, unknown>).shippingDiscountAmount),
    customerPaidAmount: safeDecimal((o as Record<string, unknown>).customerPaidAmount),
    distanceKm: (o as Record<string, unknown>).distanceKm as number | null,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
  if ('items' in o && Array.isArray(o.items)) {
    const effectiveReturns =
      'returns' in o && Array.isArray(o.returns)
        ? o.returns.filter((ret) =>
            (EFFECTIVE_RETURN_STATUSES as readonly string[]).includes(ret.status),
          )
        : [];
    const returnedByItem = new Map<string, number>();
    for (const ret of effectiveReturns) {
      for (const item of ret.items) {
        returnedByItem.set(
          item.orderItemId,
          (returnedByItem.get(item.orderItemId) ?? 0) + item.quantity,
        );
      }
    }
    base.items = (o.items as unknown as SerializedOrderItem[]).map((i) => {
      const returnedQuantity = returnedByItem.get(i.id) ?? 0;
      return {
        ...i,
        unitPrice: serializeDecimal(i.unitPrice),
        subtotal: serializeDecimal(i.subtotal),
        returnedQuantity,
        returnableQuantity: Math.max(i.quantity - returnedQuantity, 0),
      };
    });

    if ('returns' in o && Array.isArray(o.returns)) {
      const openReturn = o.returns.find((ret) =>
        (OPEN_RETURN_STATUSES as readonly string[]).includes(ret.status),
      );
      const hasEffectiveReturn = effectiveReturns.length > 0;
      const hasReturnableItem = base.items.some(
        (item) => item.returnableQuantity > 0,
      );
      const hasOpenReturn = openReturn != null;
      const canCreateReturn =
        o.status === 'DELIVERED' && !hasOpenReturn && hasReturnableItem;
      const canComplete = o.status === 'DELIVERED' && !hasEffectiveReturn;
      base.returnPolicy = {
        hasOpenReturn,
        hasEffectiveReturn,
        openReturnId: openReturn?.id ?? null,
        canCreateReturn,
        canComplete,
        createReturnReason: canCreateReturn
          ? null
          : hasOpenReturn
            ? 'Đơn hàng đang có yêu cầu trả hàng được xử lý.'
            : !hasReturnableItem
              ? 'Tất cả sản phẩm trong đơn đã được trả.'
              : 'Chỉ đơn hàng đã giao mới có thể yêu cầu trả hàng.',
        completeReason: canComplete
          ? null
          : hasEffectiveReturn
            ? 'Không thể hoàn tất đơn khi có yêu cầu trả hàng còn hiệu lực.'
            : 'Chỉ đơn hàng đã giao mới có thể hoàn tất.',
      };
    }
  }
  if ('statusHistory' in o && Array.isArray(o.statusHistory)) {
    base.statusHistory = o.statusHistory as unknown as SerializedStatusHistory[];
  }
  if ('shop' in o) base.shop = (o as OrderWithRelations).shop ?? null;
  if ('user' in o) base.user = (o as OrderWithRelations).user ?? null;
  if ('payment' in o) {
    const p = (o as OrderWithRelations).payment;
    base.payment = p == null ? null : { ...p, amount: serializeDecimal(p.amount) };
  }
  return base;
}

function generateOrderCode(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `ORD-${ts}-${rnd}`;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly financeService: FinanceService,
    private readonly feeService: FeeService,
    private readonly shippingService: ShippingService,
    private readonly walletsService: WalletsService,
    private readonly notifications: NotificationsService,
    private readonly userEvents: UserEventsPublisher,
  ) {}

  // ── Public API: create orders from a successful payment ────────────
  /**
   * Phase F5 — splits a SUCCESS payment into per-shop orders.
   * `outerClient` lets the caller run everything inside ITS transaction
   * (VNPAY callback: Payment SUCCESS + orders + finance + inventory + cart
   * clear commit or roll back together). Without it, this method opens its
   * own interactive transaction — same atomicity, standalone entrypoint.
   */
  async createOrdersFromPayment(
    paymentId: string,
    outerClient?: Prisma.TransactionClient,
  ): Promise<SerializedOrder[]> {
    const db: Prisma.TransactionClient =
      outerClient ?? (this.prisma as unknown as Prisma.TransactionClient);
    const payment = await db.payment.findUnique({ where: { id: paymentId } });
    if (payment == null) throw new NotFoundException('Payment not found');
    if (payment.status !== 'SUCCESS') {
      throw new BadRequestException('Cannot create orders for non-SUCCESS payment');
    }

    const snapshot = payment.itemsSnapshot as PaymentSnapshot | null;
    if (snapshot == null || !Array.isArray(snapshot.items) || snapshot.items.length === 0) {
      throw new BadRequestException('Payment has no items snapshot');
    }

    // Always group from snapshot for idempotent repair.
    const checkoutGroupId = payment.id;
    const distanceKm = snapshot.distanceKm ?? null;

    // Group items by shopId
    const shopGroups = new Map<string, SnapshotShopGroup>();
    for (const shopMeta of snapshot.shops) {
      const shopItems = snapshot.items.filter((i) => i.shopId === shopMeta.shopId);
      shopGroups.set(shopMeta.shopId, { items: shopItems, subtotal: shopMeta.subtotal, shopMeta });
    }
    if (shopGroups.size === 0) {
      for (const item of snapshot.items) {
        const existing = shopGroups.get(item.shopId);
        if (existing) {
          existing.items.push(item);
        } else {
          shopGroups.set(item.shopId, {
            items: [item],
            subtotal: item.lineTotal,
            shopMeta: { shopId: item.shopId, shopName: '', subtotal: item.lineTotal, itemIds: [] },
          });
        }
      }
    }

    // Calculate platform fee rate
    const feeRate = this.feeService.feeRate();

    // Idempotent: if orders already exist for this payment, ensure finance completeness and return them.
    const existingOrders = await db.order.findMany({ where: { paymentId } });
    if (existingOrders.length > 0) {
      const repairExisting = async (client: Prisma.TransactionClient) => {
        for (const order of existingOrders) {
          const group = shopGroups.get(order.shopId);
          if (group == null) continue;
          await this.repairExistingOrderEscrow(
            client,
            { id: order.id, shopId: order.shopId, paymentId },
            snapshot,
            group,
            feeRate,
          );
        }
      };

      if (outerClient != null) {
        await repairExisting(outerClient);
      } else {
        await (this.prisma as unknown as PrismaClient).$transaction(repairExisting);
      }
      return existingOrders.map(serializeOrder);
    }

    // Atomic: create orders + finance + deduct inventory + clear cart
    const createAll = async (client: Prisma.TransactionClient): Promise<SerializedOrder[]> => {
      const orders: SerializedOrder[] = [];

      for (const [shopId, group] of shopGroups) {
        const orderId = this.newId();
        const orderCode = generateOrderCode();

        // Phase 7: compute per-shop finance from snapshot
        const shopProductAmount = new Prisma.Decimal(group.subtotal);
        const shopSellerDiscount = new Prisma.Decimal(group.shopMeta.sellerDiscount ?? '0.00');
        const shopGross = shopProductAmount.minus(shopSellerDiscount);
        const shopPlatformFee = shopGross.mul(feeRate);
        const shopSellerAmount = shopGross.minus(shopPlatformFee);
        const shopShippingFee = new Prisma.Decimal(group.shopMeta.shippingFee ?? '30000');
        const shopShippingDiscount = new Prisma.Decimal(group.shopMeta.shippingDiscount ?? '0.00');
        const shopCustomerPaid = new Prisma.Decimal(group.shopMeta.customerPaid ?? group.subtotal);

        const order = await client.order.create({
          data: {
            id: orderId,
            orderCode,
            userId: payment.userId,
            shopId,
            paymentId: payment.id,
            checkoutGroupId,
            status: 'PREPARING',
            subtotal: shopProductAmount,
            totalAmount: shopCustomerPaid,
            // Immutable snapshot captured at payment time. The live address
            // book is never read again for this order.
            shippingAddressSnapshot:
              snapshot.shippingAddress != null
                ? (snapshot.shippingAddress as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            // Phase 7 finance snapshot
            productAmount: shopProductAmount,
            sellerDiscountAmount: shopSellerDiscount,
            adminDiscountAmount: new Prisma.Decimal(snapshot.adminDiscountAmount ?? '0.00').div(shopGroups.size),
            shippingFee: shopShippingFee,
            shippingDiscountAmount: shopShippingDiscount,
            customerPaidAmount: shopCustomerPaid,
            distanceKm,
          },
        });

        // Create order items from snapshot
        for (const item of group.items) {
          await client.orderItem.create({
            data: {
              id: this.newId(),
              orderId,
              productId: item.productId,
              productName: item.name,
              unitPrice: new Prisma.Decimal(item.unitPrice),
              quantity: item.quantity,
              subtotal: new Prisma.Decimal(item.lineTotal),
            },
          });
        }

        // Create initial status history: null → PREPARING
        await client.orderStatusHistory.create({
          data: {
            id: this.newId(),
            orderId,
            fromStatus: null,
            toStatus: 'PREPARING',
            changedByUserId: null,
          },
        });

        // Phase 7: Platform fee record
        if (shopPlatformFee.gt(0)) {
          await client.platformFee.create({
            data: {
              id: this.newId(),
              orderId,
              shopId,
              feeRate,
              feeAmount: shopPlatformFee,
              calculationBase: shopGross,
            },
          });
        }

        // Phase 7: Seller settlement record
        const settlement = await client.sellerSettlement.create({
          data: {
            id: this.newId(),
            shopId,
            orderId,
            grossAmount: shopGross,
            sellerDiscount: shopSellerDiscount,
            adminDiscount: new Prisma.Decimal(snapshot.adminDiscountAmount ?? '0.00').div(shopGroups.size),
            platformFee: shopPlatformFee,
            sellerAmount: shopSellerAmount,
            status: 'PENDING',
          },
        });

        // Phase 7: Financial transaction records (inside same transaction for atomicity)
        await this.financeService.financialTxnsForShop(
          {
            paymentId,
            orderId,
            productAmount: shopProductAmount,
            sellerDiscount: shopSellerDiscount,
            adminDiscount: new Prisma.Decimal(snapshot.adminDiscountAmount ?? '0.00').div(shopGroups.size),
            shippingFee: shopShippingFee,
            shippingDiscount: shopShippingDiscount,
            customerPaid: shopCustomerPaid,
            platformFee: shopPlatformFee,
          },
          client,
        );

        // Credit the seller's net amount inside this same payment transaction.
        // The amount comes from the settlement row just written, so the wallet
        // always matches the immutable financial snapshot. A repeated
        // return/IPN is a no-op because the credit helper claims the unique
        // SELLER_SETTLEMENT ledger row before mutating the wallet.
        await this.walletsService.creditOrderSettlement(
          paymentId,
          orderId,
          shopId,
          settlement.sellerAmount,
          client,
        );

        const shop = await client.shop.findUnique({
          where: { id: shopId },
          select: { ownerId: true },
        });
        if (shop == null) throw new NotFoundException('Shop not found');
        await this.notifications.createOrderNotification(
          payment.userId,
          `Đã thanh toán ${orderCode}`,
          'Đơn hàng đã được thanh toán và đang chờ shop xử lý.',
          `/orders/${orderId}`,
          client,
        );
        await this.notifications.createOrderNotification(
          shop.ownerId,
          `Đơn hàng mới ${orderCode}`,
          'Bạn vừa nhận được một đơn hàng đã thanh toán.',
          `/seller/orders?orderId=${encodeURIComponent(orderId)}`,
          client,
        );

        orders.push(serializeOrder(order));
      }

      // Deduct inventory for all items. Conditional decrement is atomic: under
      // concurrent checkouts the row lock re-evaluates `quantity >= n` on the
      // committed value, so stock can never go negative (read-then-check could).
      for (const item of snapshot.items) {
        const deducted = await client.inventory.updateMany({
          where: { productId: item.productId, quantity: { gte: item.quantity } },
          data: { quantity: { decrement: item.quantity } },
        });
        if (deducted.count === 0) {
          throw new ConflictException(`Insufficient inventory for product ${item.productId}`);
        }
      }

      // Clear only cart rows included in this payment snapshot. A partial
      // checkout must preserve the user's unselected products. Snapshots
      // without item ids (defensive fallback) clear the whole cart as before.
      const checkedOutCartItemIds = snapshot.shops.flatMap((shop) => shop.itemIds ?? []);
      const cart = await client.cart.findUnique({ where: { userId: payment.userId } });
      if (cart != null) {
        if (checkedOutCartItemIds.length > 0) {
          await client.cartItem.deleteMany({
            where: { cartId: cart.id, id: { in: checkedOutCartItemIds } },
          });
        } else {
          await client.cartItem.deleteMany({ where: { cartId: cart.id } });
        }
      }

      return orders;
    };

    return outerClient != null
      ? createAll(outerClient)
      : (this.prisma as unknown as PrismaClient).$transaction(createAll);
  }

  // ── User endpoints ─────────────────────────────────────────────────
  async listMyOrders(
    userId: string,
    opts: { status?: OrderStatus; page?: number; limit?: number } = {},
  ): Promise<{ data: SerializedOrder[]; meta: { page: number; limit: number; total: number; totalPages: number } }> {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 20));
    const where: Prisma.OrderWhereInput = { userId, ...(opts.status != null ? { status: opts.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { shop: { select: { id: true, name: true, slug: true } } },
      }),
      this.prisma.order.count({ where }),
    ]);
    return {
      data: rows.map(serializeOrder),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getMyOrder(userId: string, orderId: string): Promise<SerializedOrder> {
    const order = await this.loadOrderWithRelations(orderId);
    if (order.userId !== userId) throw new NotFoundException('Order not found');
    return serializeOrder(order);
  }

  async cancelMyOrder(userId: string, orderId: string): Promise<SerializedOrder> {
    const order = await this.loadOrderWithRelations(orderId);
    if (order.userId !== userId) throw new NotFoundException('Order not found');
    requireValidTransition(order.status, 'CANCELLED');
    await this.updateOrderStatus(orderId, 'CANCELLED', userId);
    return this.loadOrderAndSerialize(orderId);
  }

  /** Buyer confirms receipt: DELIVERED → COMPLETED (releases escrow). */
  async completeMyOrder(userId: string, orderId: string): Promise<SerializedOrder> {
    const order = await this.loadOrderWithRelations(orderId);
    if (order.userId !== userId) throw new NotFoundException('Order not found');
    requireValidTransition(order.status, 'COMPLETED');
    await this.completeOrder(orderId, userId);
    return this.loadOrderAndSerialize(orderId);
  }

  /**
   * Complete an order (DELIVERED → COMPLETED) and release its escrowed seller
   * funds from `holdBalance` into the withdrawable `balance`.
   *
   * Concurrency: everything happens in ONE transaction that first takes a
   * `SELECT ... FOR UPDATE` lock on the order row. That row lock is the
   * serialization point between the three flows that touch the same money —
   * this completion, a buyer creating a return, and a refund executing — so
   * none of them can interleave and double-move funds.
   *
   * Legacy orders (credited to `balance` before escrow existed) are detected
   * via the settlement ledger marker and complete without touching the wallet.
   */
  async completeOrder(orderId: string, changedByUserId: string): Promise<SerializedOrder> {
    const txHost = this.prisma as unknown as PrismaClient;
    await txHost.$transaction(async (tx) => {
      // Row lock first: blocks concurrent return creation / refund execution
      // on this order until this transaction commits or rolls back.
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;

      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: { id: true, status: true, deliveredAt: true, updatedAt: true, paymentId: true, shopId: true },
      });
      if (order == null) throw new NotFoundException('Order not found');
      if (order.status !== 'DELIVERED') {
        throw new ConflictException('Only DELIVERED orders can be completed');
      }

      // A return still in flight blocks completion — the buyer may get a
      // refund instead, and completing now would release funds twice.
      const blockingReturns = await tx.return.count({
        where: {
          orderId,
          status: { in: [...EFFECTIVE_RETURN_STATUSES] },
        },
      });
      if (blockingReturns > 0) {
        throw new ConflictException(
          'Không thể hoàn tất đơn khi có yêu cầu trả hàng còn hiệu lực.',
        );
      }

      // Compare-and-set on the status: two concurrent completions cannot both
      // pass, the loser updates 0 rows and the transaction rolls back.
      const changed = await tx.order.updateMany({
        where: { id: orderId, status: 'DELIVERED' },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          // Legacy rows delivered before this field existed: approximate the
          // delivery time with the row's last update (the DELIVERED write).
          ...(order.deliveredAt == null ? { deliveredAt: order.updatedAt } : {}),
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException('Order status changed concurrently — retry');
      }

      // Release escrow: hold → balance for the seller's net amount minus any
      // hold debits already consumed by executed refunds. Legacy orders
      // (WALLET_CREDIT marker / never credited) release 0.
      const settlement = await tx.sellerSettlement.findUnique({
        where: { orderId },
        select: { sellerAmount: true },
      });
      if (settlement != null && settlement.sellerAmount.gt(0)) {
        await this.walletsService.releaseOrderHold(
          order.paymentId,
          orderId,
          order.shopId,
          settlement.sellerAmount,
          tx,
        );
        // Settlement is settled by completion — the admin "settle" action on a
        // READY row stays available for orders completed before this change.
        await tx.sellerSettlement.updateMany({
          where: { orderId, status: { in: ['PENDING', 'READY'] } },
          data: { status: 'SETTLED' },
        });
      }

      await tx.orderStatusHistory.create({
        data: {
          id: this.newId(),
          orderId,
          fromStatus: 'DELIVERED',
          toStatus: 'COMPLETED',
          changedByUserId,
        },
      });
    });
    return this.loadOrderAndSerialize(orderId);
  }

  // ── Seller endpoints ───────────────────────────────────────────────
  async listSellerOrders(
    sellerId: string,
    shopId: string,
    opts: { status?: OrderStatus; page?: number; limit?: number } = {},
  ): Promise<{ data: SerializedOrder[]; meta: { page: number; limit: number; total: number; totalPages: number } }> {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 20));
    const where: Prisma.OrderWhereInput = {
      shopId,
      ...(opts.status != null ? { status: opts.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          user: { select: { id: true, fullName: true, email: true } },
          payment: { select: { id: true, status: true, paymentMethod: true, amount: true, createdAt: true } },
        },
      }),
      this.prisma.order.count({ where }),
    ]);
    return {
      data: rows.map(serializeOrder),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getSellerOrder(sellerId: string, shopId: string, orderId: string): Promise<SerializedOrder> {
    const order = await this.loadOrderWithRelations(orderId);
    if (order.shopId !== shopId) {
      throw new ForbiddenException('Order does not belong to your shop');
    }
    return this.attachEscrowStatus(serializeOrder(order));
  }

  /**
   * Thesis-demo repair: credit a waiting order's missing escrow hold.
   *
   * For orders processed before the escrow hotfix shipped, the payment is
   * already SUCCESS but the per-order SELLER_SETTLEMENT ledger marker was
   * never claimed, so Wallet.holdBalance never received the seller's net
   * amount. This re-runs the same repair steps the payment callback uses —
   * finance ledger reconstruction (`ensureFinanceForExistingOrder`) followed
   * by the compare-and-set credit (`creditOrderSettlement`) — inside ONE
   * transaction that first row-locks the order.
   *
   * Guards: JWT/SELLER ownership via the seller controller; order must still
   * be PREPARING; payment must already be SUCCESS (a PENDING payment must go
   * through payment dev-finalize so finalization, order creation and escrow
   * stay atomic). Available in production builds for the thesis demo; all
   * business guards remain mandatory. Money errors propagate and roll the
   * transaction back; repeated calls are no-ops because the ledger claim is
   * idempotent.
   */
  async devResyncOrderEscrow(shopId: string, orderId: string): Promise<SerializedOrder> {
    let credited = false;
    const txHost = this.prisma as unknown as PrismaClient;
    await txHost.$transaction(async (tx) => {
      // Row lock first: serializes against concurrent status changes and
      // duplicate re-sync calls on the same order.
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;

      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: { id: true, shopId: true, status: true, paymentId: true },
      });
      if (order == null) throw new NotFoundException('Order not found');
      if (order.shopId !== shopId) {
        throw new ForbiddenException('Order does not belong to your shop');
      }
      if (order.status !== 'PREPARING') {
        throw new BadRequestException('Only orders awaiting processing can be re-synced');
      }

      const payment = await tx.payment.findUnique({
        where: { id: order.paymentId },
        select: { id: true, status: true, itemsSnapshot: true },
      });
      if (payment == null) throw new NotFoundException('Payment not found');
      if (payment.status !== 'SUCCESS') {
        throw new BadRequestException('Payment is not successful yet — use payment dev-finalize');
      }
      const snapshot = payment.itemsSnapshot as PaymentSnapshot | null;
      if (
        snapshot == null ||
        !Array.isArray(snapshot.items) ||
        snapshot.items.length === 0 ||
        !Array.isArray(snapshot.shops)
      ) {
        throw new BadRequestException('Payment has no items snapshot');
      }
      const shopMeta = snapshot.shops.find((s) => s.shopId === order.shopId);
      if (shopMeta == null) {
        throw new BadRequestException('Order shop is not part of the payment snapshot');
      }
      const group: SnapshotShopGroup = {
        items: snapshot.items.filter((item) => item.shopId === order.shopId),
        subtotal: shopMeta.subtotal,
        shopMeta,
      };

      credited = await this.repairExistingOrderEscrow(
        tx,
        { id: order.id, shopId: order.shopId, paymentId: payment.id },
        snapshot,
        group,
        this.feeService.feeRate(),
        { requireSettlement: true },
      );
    });

    // Refreshed detail incl. the per-order escrow state after commit.
    const order = await this.loadOrderWithRelations(orderId);
    return {
      ...(await this.attachEscrowStatus(serializeOrder(order))),
      escrowCreditedNow: credited,
    };
  }

  /** Attach the per-order escrow state derived from the SELLER_SETTLEMENT ledger marker. */
  private async attachEscrowStatus(order: SerializedOrder): Promise<SerializedOrder> {
    const settlementTxn = await this.prisma.financialTransaction.findFirst({
      where: { orderId: order.id, type: 'SELLER_SETTLEMENT' },
      select: { reference: true },
    });
    return { ...order, escrowStatus: classifyEscrowReference(settlementTxn?.reference, order.id) };
  }

  /**
   * Repair one existing order's finance ledger and escrow credit inside the
   * caller's transaction — the exact steps the payment-success callback uses,
   * reused by both the idempotent re-entry of `createOrdersFromPayment` and
   * the dev-only `devResyncOrderEscrow`.
   *
   * `requireSettlement` (dev re-sync) aborts when the settlement still cannot
   * be reconstructed; the callback repair path treats a missing/non-positive
   * settlement as a no-op, exactly as before.
   */
  private async repairExistingOrderEscrow(
    client: Prisma.TransactionClient,
    order: { id: string; shopId: string; paymentId: string },
    snapshot: PaymentSnapshot,
    group: SnapshotShopGroup,
    feeRate: Prisma.Decimal,
    opts: { requireSettlement?: boolean } = {},
  ): Promise<boolean> {
    await this.financeService.ensureFinanceForExistingOrder(
      {
        paymentId: order.paymentId,
        orderId: order.id,
        shopId: order.shopId,
        snapshot: {
          productAmount: group.subtotal,
          sellerDiscountAmount: group.shopMeta.sellerDiscount ?? '0.00',
          adminDiscountAmount: snapshot.adminDiscountAmount ?? '0.00',
          shippingFee: group.shopMeta.shippingFee ?? '30000',
          shippingDiscountAmount: group.shopMeta.shippingDiscount ?? '0.00',
          customerPaidAmount: group.shopMeta.customerPaid ?? group.subtotal,
        },
        feeRate,
      },
      client,
    );

    const settlement = await client.sellerSettlement.findUnique({
      where: { orderId: order.id },
      select: { sellerAmount: true },
    });
    if (settlement == null || !settlement.sellerAmount.gt(0)) {
      if (opts.requireSettlement == true) {
        throw new ConflictException('Seller settlement could not be reconstructed for this order');
      }
      return false;
    }
    // Idempotent: the credit is claimed on the order's SELLER_SETTLEMENT
    // ledger row, so repeated repair never double-credits the wallet.
    return this.walletsService.creditOrderSettlement(
      order.paymentId,
      order.id,
      order.shopId,
      settlement.sellerAmount,
      client,
    );
  }

  async updateSellerOrderStatus(
    sellerId: string,
    shopId: string,
    orderId: string,
    toStatus: OrderStatus,
    tracking?: { carrierName?: string; trackingCode?: string; estimatedDelivery?: string | Date | null },
  ): Promise<SerializedOrder> {
    const order = await this.loadOrderWithRelations(orderId);
    if (order.shopId !== shopId) {
      throw new ForbiddenException('Order does not belong to your shop');
    }
    requireValidTransition(order.status, toStatus);

    // Moving an order to SHIPPING requires carrier + tracking info so the
    // buyer can follow the shipment. It is validated in the service as well,
    // not only in the DTO, so any caller of the service gets the same rule.
    const normalized = this.normalizeTracking(toStatus, tracking);

    await this.updateOrderStatus(orderId, toStatus, sellerId, normalized);

    // Phase 7: When DELIVERED, update settlement status to READY
    if (toStatus === 'DELIVERED') {
      await this.prisma.sellerSettlement.updateMany({
        where: { orderId, status: 'PENDING' },
        data: { status: 'READY' },
      });
    }

    return this.loadOrderAndSerialize(orderId);
  }

  /** Normalize/validate shipping tracking for a status transition. */
  private normalizeTracking(
    toStatus: OrderStatus,
    tracking?: { carrierName?: string; trackingCode?: string; estimatedDelivery?: string | Date | null },
  ): OrderTracking | undefined {
    const carrierName = tracking?.carrierName?.trim();
    const trackingCode = tracking?.trackingCode?.trim();
    const hasEstimated = tracking?.estimatedDelivery !== undefined;

    // A shipment without a carrier reference would strand the buyer. Every
    // entry into SHIPPING must carry both the carrier and its tracking code.
    if (toStatus === 'SHIPPING') {
      if (carrierName == null || carrierName.length === 0 || trackingCode == null || trackingCode.length === 0) {
        throw new BadRequestException('carrierName and trackingCode are required when shipping an order');
      }
    }

    // Partial tracking data is rejected: half a shipment reference is worse
    // than none, because the buyer would see a carrier without a tracking code.
    if ((carrierName != null) !== (trackingCode != null)) {
      throw new BadRequestException('carrierName and trackingCode must be provided together');
    }
    if (carrierName == null && trackingCode == null && hasEstimated) {
      throw new BadRequestException(
        'carrierName and trackingCode are required when setting estimatedDelivery',
      );
    }
    if (carrierName == null && trackingCode == null) return undefined;

    return {
      carrierName,
      trackingCode,
      estimatedDelivery: tracking?.estimatedDelivery,
    };
  }

  /** Seller sets/updates the carrier tracking of a SHIPPING order. */
  async updateSellerOrderTracking(
    sellerId: string,
    shopId: string,
    orderId: string,
    dto: { carrierName: string; trackingCode: string; estimatedDelivery?: string | Date | null },
  ): Promise<SerializedOrder> {
    const order = await this.loadOrderWithRelations(orderId);
    if (order.shopId !== shopId) {
      throw new ForbiddenException('Order does not belong to your shop');
    }
    const TRACKABLE: OrderStatus[] = ['SHIPPING', 'ARRIVED', 'DELIVERED'];
    if (!TRACKABLE.includes(order.status)) {
      throw new ConflictException(
        'Tracking can only be updated after the order has been shipped',
      );
    }
    const carrierName = dto.carrierName?.trim();
    const trackingCode = dto.trackingCode?.trim();
    if (carrierName == null || carrierName.length === 0) {
      throw new BadRequestException('carrierName is required');
    }
    if (trackingCode == null || trackingCode.length === 0) {
      throw new BadRequestException('trackingCode is required');
    }

    const txHost = this.prisma as unknown as PrismaClient;
    await txHost.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`,
      );
      const current = await tx.order.findUnique({
        where: { id: orderId },
        select: { shopId: true, status: true },
      });
      if (current == null) throw new NotFoundException('Order not found');
      if (current.shopId !== shopId) {
        throw new ForbiddenException('Order does not belong to your shop');
      }
      if (!TRACKABLE.includes(current.status)) {
        throw new ConflictException(
          'Tracking can only be updated after the order has been shipped',
        );
      }

      const now = new Date();
      const estimatedDelivery = parseEstimatedDelivery(
        dto.estimatedDelivery,
        now,
      );
      if (estimatedDelivery !== undefined) {
        const packedHistory = await tx.orderStatusHistory.findFirst({
          where: { orderId, toStatus: 'PACKED' },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        });
        assertEstimatedDeliveryAfterPacked(
          estimatedDelivery,
          packedHistory?.createdAt ?? null,
        );
      }

      const updated = await tx.order.updateMany({
        where: { id: orderId, shopId, status: { in: TRACKABLE } },
        data: {
          carrierName,
          trackingCode,
          ...(estimatedDelivery !== undefined ? { estimatedDelivery } : {}),
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException(
          'Order is no longer SHIPPING — refresh and retry',
        );
      }
    });
    return this.loadOrderAndSerialize(orderId);
  }

  // ── Admin endpoints ────────────────────────────────────────────────
  async listAdminOrders(
    opts: { status?: OrderStatus; shopId?: string; page?: number; limit?: number } = {},
  ): Promise<{ data: SerializedOrder[]; meta: { page: number; limit: number; total: number; totalPages: number } }> {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 20));
    const where: Prisma.OrderWhereInput = {
      ...(opts.status != null ? { status: opts.status } : {}),
      ...(opts.shopId != null ? { shopId: opts.shopId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          user: { select: { id: true, fullName: true, email: true } },
          shop: { select: { id: true, name: true, slug: true } },
        },
      }),
      this.prisma.order.count({ where }),
    ]);
    return {
      data: rows.map(serializeOrder),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getAdminOrder(orderId: string): Promise<SerializedOrder> {
    return this.loadOrderAndSerialize(orderId);
  }

  // ── Helpers ────────────────────────────────────────────────────────
  private async loadOrderWithRelations(orderId: string): Promise<OrderWithRelations> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
        shop: { select: { id: true, name: true, slug: true } },
        user: { select: { id: true, fullName: true, email: true } },
        payment: { select: { id: true, status: true, paymentMethod: true, amount: true, createdAt: true } },
        returns: {
          include: { items: { select: { orderItemId: true, quantity: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (order == null) throw new NotFoundException('Order not found');
    return order as OrderWithRelations;
  }

  private async loadOrderAndSerialize(orderId: string): Promise<SerializedOrder> {
    const order = await this.loadOrderWithRelations(orderId);
    return serializeOrder(order);
  }

  /**
   * Status transition with compare-and-set.
   *
   * The update is conditional on the status observed before the transaction,
   * so two concurrent transitions cannot both succeed: the loser updates 0
   * rows and the whole transaction rolls back instead of writing a second,
   * contradictory status history row.
   */
  private async updateOrderStatus(
    orderId: string,
    toStatus: OrderStatus,
    changedByUserId: string,
    tracking?: OrderTracking,
  ): Promise<void> {
    const txHost = this.prisma as unknown as PrismaClient;
    let committedEvent:
      | {
          userId: string;
          notification?: {
            id: string;
            type: import('@prisma/client').NotificationType;
            link: string;
            createdAt?: Date;
          };
          occurredAt: Date;
        }
      | undefined;
    await txHost.$transaction(async (tx) => {
      const current = await tx.order.findUnique({
        where: { id: orderId },
        select: { status: true, userId: true, orderCode: true },
      });
      if (current == null) throw new NotFoundException('Order not found');
      const fromStatus = current.status;
      const now = new Date();
      const estimatedDelivery = parseEstimatedDelivery(
        tracking?.estimatedDelivery,
        now,
      );
      if (estimatedDelivery !== undefined) {
        const packedHistory = await tx.orderStatusHistory.findFirst({
          where: { orderId, toStatus: 'PACKED' },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        });
        assertEstimatedDeliveryAfterPacked(
          estimatedDelivery,
          packedHistory?.createdAt ?? null,
        );
      }

      const changed = await tx.order.updateMany({
        where: { id: orderId, status: fromStatus },
        data: {
          status: toStatus,
          // Delivery timestamp is stamped exactly once, at the DELIVERED
          // transition — the auto-complete deadline is computed from it.
          ...(toStatus === 'DELIVERED' ? { deliveredAt: now } : {}),
          ...(tracking?.carrierName !== undefined ? { carrierName: tracking.carrierName } : {}),
          ...(tracking?.trackingCode !== undefined ? { trackingCode: tracking.trackingCode } : {}),
          ...(estimatedDelivery !== undefined
            ? { estimatedDelivery }
            : {}),
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException('Order status changed concurrently — retry');
      }

      await tx.orderStatusHistory.create({
        data: {
          id: this.newId(),
          orderId,
          fromStatus,
          toStatus,
          changedByUserId,
        },
      });

      const notificationCopy: Partial<Record<OrderStatus, { title: string; message: string }>> = {
        PACKED: {
          title: `Đơn ${current.orderCode} đã đóng gói`,
          message: 'Shop đã đóng gói đơn hàng của bạn.',
        },
        SHIPPING: {
          title: `Đơn ${current.orderCode} đang giao`,
          message: 'Đơn hàng đã được bàn giao cho đơn vị vận chuyển.',
        },
        ARRIVED: {
          title: `Đơn ${current.orderCode} đã đến`,
          message: 'Đơn hàng đã đến nơi giao và đang chờ bạn nhận hàng.',
        },
        DELIVERED: {
          title: `Đơn ${current.orderCode} đã giao`,
          message: 'Đơn hàng đã được giao đến bạn.',
        },
        CANCELLED: {
          title: `Đơn ${current.orderCode} đã hủy`,
          message: 'Đơn hàng của bạn đã bị hủy.',
        },
      };
      const copy = notificationCopy[toStatus];
      let notification:
        | {
            id: string;
            type: import('@prisma/client').NotificationType;
            link: string;
            createdAt?: Date;
          }
        | undefined;
      if (copy != null) {
        notification = await this.notifications.createOrderNotification(
          current.userId,
          copy.title,
          copy.message,
          `/orders/${orderId}`,
          tx,
        );
      }
      committedEvent = {
        userId: current.userId,
        notification,
        occurredAt: now,
      };
    });

    if (committedEvent?.notification != null) {
      this.userEvents.publishNotificationCreated(
        committedEvent.userId,
        this.userEvents.notificationEvent(committedEvent.notification),
      );
    }
    if (
      committedEvent != null &&
      (toStatus === 'ARRIVED' || toStatus === 'DELIVERED')
    ) {
      this.userEvents.publishOrderUpdated(
        committedEvent.userId,
        this.userEvents.orderEvent(
          orderId,
          toStatus,
          committedEvent.occurredAt,
        ),
      );
    }
  }

  private newId(): string {
    return (
      Math.random().toString(36).slice(2, 10) +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 6)
    );
  }
  async listPractice(){
    return this.prisma.order.findMany({take:10,orderBy:{createdAt:'desc'}}
    )
  }
  async createPractice(productId:string, quanlity:number){
    return(this.prisma as unknown as PrismaClient).$transaction(async(tx)=>{
      const product = await tx.product.findUnique({where:{id:productId}});
      if(!product) throw new NotFoundException('Product not found');
      const user= await tx.user.findFirst();
      const payment = await tx.payment.findFirst();
      if(!user||!payment) throw new BadRequestException('Thiếu dữ liệu');
      const stock = await tx.inventory.updateMany({
        where:{productId,quantity:{gte:quanlity}},
        data:{quantity:{decrement:quanlity}},
      })
      if(stock.count===0)throw new ConflictException('hết hàng')
      const pricing = calculateProductPricing(product);
      const total = pricing.finalPrice.mul(quanlity)
      return tx.order.create({
      data:{
        id:this.newId(),
        orderCode:generateOrderCode(),
        userId:user.id,
        shopId:product.shopId,
        paymentId:payment.id,
        checkoutGroupId:payment.id,
        status:'PREPARING',
        subtotal:total,
        totalAmount:total,
        shippingAddressSnapshot:Prisma.JsonNull
      }
    })
    })
  }
  async updateStatusPractice(id:string,status:OrderStatus){
    return this.prisma.order.update({where:{id},data:{status}})
  }
}
