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
import { PrismaService } from '../prisma/prisma.service.js';
import { FinanceService } from '../finance/finance.service.js';
import { FeeService } from '../finance/fee.service.js';
import { ShippingService } from '../shipping/shipping.service.js';

// ── Status transition state machine ───────────────────────────────────
const VALID_TRANSITIONS: Record<string, OrderStatus[]> = {
  PREPARING: ['PACKED', 'CANCELLED'],
  PACKED:    ['SHIPPING'],
  SHIPPING:  ['ARRIVED'],
  ARRIVED:   ['DELIVERED'],
  DELIVERED: [],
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
  shop?: { id: string; name: string; slug: string } | null;
  user?: { id: string; fullName: string; email: string } | null;
};

type SerializedOrderItem = {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  unitPrice: string;
  quantity: number;
  subtotal: string;
  createdAt: Date;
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
    base.items = (o.items as unknown as SerializedOrderItem[]).map((i) => ({
      ...i,
      unitPrice: serializeDecimal(i.unitPrice),
      subtotal: serializeDecimal(i.subtotal),
    }));
  }
  if ('statusHistory' in o && Array.isArray(o.statusHistory)) {
    base.statusHistory = o.statusHistory as unknown as SerializedStatusHistory[];
  }
  if ('shop' in o) base.shop = (o as OrderWithRelations).shop ?? null;
  if ('user' in o) base.user = (o as OrderWithRelations).user ?? null;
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
  ) {}

  // ── Public API: create orders from a successful payment ────────────
  async createOrdersFromPayment(paymentId: string): Promise<SerializedOrder[]> {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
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
    const shopGroups = new Map<string, { items: SnapshotItem[]; subtotal: string; shopMeta: SnapshotShop }>();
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
    const existingOrders = await this.prisma.order.findMany({ where: { paymentId } });
    if (existingOrders.length > 0) {
      const txClient = this.prisma as unknown as PrismaClient;
      await txClient.$transaction(async (client) => {
        for (const o of existingOrders) {
          const group = shopGroups.get(o.shopId);
          if (group == null) continue;
          await this.financeService.ensureFinanceForExistingOrder(
            {
              paymentId,
              orderId: o.id,
              shopId: o.shopId,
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
        }
      });
      return existingOrders.map(serializeOrder);
    }

    // Atomic: create orders + finance + deduct inventory + clear cart
    const tx = this.prisma as unknown as PrismaClient;
    const createdOrders = await tx.$transaction(async (client) => {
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
            shippingAddressSnapshot: Prisma.JsonNull,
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
        await client.sellerSettlement.create({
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

        orders.push(serializeOrder(order));
      }

      // Deduct inventory for all items
      for (const item of snapshot.items) {
        const inventory = await client.inventory.findUnique({ where: { productId: item.productId } });
        if (inventory == null) {
          throw new ConflictException(`Inventory not found for product ${item.productId}`);
        }
        if (inventory.quantity < item.quantity) {
          throw new ConflictException(`Insufficient inventory for product ${item.productId}`);
        }
        await client.inventory.update({
          where: { productId: item.productId },
          data: { quantity: { decrement: item.quantity } },
        });
      }

      // Clear cart
      const cart = await client.cart.findUnique({ where: { userId: payment.userId } });
      if (cart != null) {
        await client.cartItem.deleteMany({ where: { cartId: cart.id } });
      }

      return orders;
    });

    return createdOrders;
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
    return serializeOrder(order);
  }

  async updateSellerOrderStatus(
    sellerId: string,
    shopId: string,
    orderId: string,
    toStatus: OrderStatus,
  ): Promise<SerializedOrder> {
    const order = await this.loadOrderWithRelations(orderId);
    if (order.shopId !== shopId) {
      throw new ForbiddenException('Order does not belong to your shop');
    }
    requireValidTransition(order.status, toStatus);
    await this.updateOrderStatus(orderId, toStatus, sellerId);

    // Phase 7: When DELIVERED, update settlement status to READY
    if (toStatus === 'DELIVERED') {
      await this.prisma.sellerSettlement.updateMany({
        where: { orderId, status: 'PENDING' },
        data: { status: 'READY' },
      });
    }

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
      },
    });
    if (order == null) throw new NotFoundException('Order not found');
    return order as OrderWithRelations;
  }

  private async loadOrderAndSerialize(orderId: string): Promise<SerializedOrder> {
    const order = await this.loadOrderWithRelations(orderId);
    return serializeOrder(order);
  }

  private async updateOrderStatus(orderId: string, toStatus: OrderStatus, changedByUserId: string): Promise<void> {
    const current = await this.prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
    await this.prisma.$transaction([
      this.prisma.order.update({ where: { id: orderId }, data: { status: toStatus } }),
      this.prisma.orderStatusHistory.create({
        data: {
          id: this.newId(),
          orderId,
          fromStatus: current?.status ?? null,
          toStatus,
          changedByUserId,
        },
      }),
    ]);
  }

  private newId(): string {
    return (
      Math.random().toString(36).slice(2, 10) +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 6)
    );
  }
}
