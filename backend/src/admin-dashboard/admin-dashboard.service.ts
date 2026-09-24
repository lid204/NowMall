import { Injectable } from '@nestjs/common';
import { serializeDecimal } from '../common/serializers.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStats() {
    const [users, sellers, shops, products, inventorySum, orders, ordersByStatus, recentOrders] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: 'SELLER' } }),
      this.prisma.shop.count(),
      this.prisma.product.count(),
      this.prisma.inventory.aggregate({ _sum: { quantity: true } }),
      this.prisma.order.count(),
      this.prisma.order.groupBy({ by: ['status'], _count: true }),
      this.prisma.order.findMany({ orderBy: { createdAt: 'desc' }, take: 10, include: { shop: { select: { name: true } } } }),
    ]);

    const byStatus: Record<string, number> = { PREPARING: 0, PACKED: 0, SHIPPING: 0, ARRIVED: 0, DELIVERED: 0, CANCELLED: 0 };
    for (const g of ordersByStatus) byStatus[g.status] = g._count;

    return {
      counts: { users, sellers, shops, products, orders, totalInventory: inventorySum._sum.quantity ?? 0 },
      byStatus,
      recentOrders: recentOrders.map((o) => ({
        id: o.id,
        orderCode: o.orderCode,
        status: o.status,
        totalAmount: serializeDecimal(o.totalAmount),
        shopName: o.shop?.name ?? null,
        createdAt: o.createdAt,
      })),
    };
  }
}
