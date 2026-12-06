import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { OrderStatus } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateReviewDto } from './dto/create-review.dto.js';

type SerializedReview = {
  id: string;
  userId: string;
  productId: string;
  orderId: string;
  orderItemId: string;
  rating: number;
  content: string | null;
  createdAt: Date;
  product?: { id: string; name: string; slug: string } | null;
  user?: { id: string; fullName: string } | null;
  order?: { id: string; orderCode: string; status: OrderStatus } | null;
};

function newId(): string {
  return `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function serialize(r: {
  id: string;
  userId: string;
  productId: string;
  orderId: string;
  orderItemId: string;
  rating: number;
  content: string | null;
  createdAt: Date;
  product?: { id: string; name: string; slug: string } | null;
  user?: { id: string; fullName: string } | null;
  order?: { id: string; orderCode: string; status: OrderStatus } | null;
}): SerializedReview {
  return { ...r };
}

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Create a review. Rules:
   * - OrderItem must exist and belong to the current user.
   * - Order must be DELIVERED.
   * - One review per OrderItem (@@unique on orderItemId).
   * - Rating 1..5 (DTO-level), content ≤ 2000 (DTO-level).
   */
  async createReview(userId: string, dto: CreateReviewDto): Promise<SerializedReview> {
    const productId = dto.productId.trim();
    const orderItemId = dto.orderItemId.trim();
    const content = dto.content?.trim() || null;
    if (!productId || !orderItemId) {
      throw new BadRequestException('productId and orderItemId are required');
    }

    const orderItem = await this.prisma.orderItem.findUnique({
      where: { id: orderItemId },
      include: { order: true },
    });
    if (orderItem == null || orderItem.productId !== productId || orderItem.order.userId !== userId) {
      throw new NotFoundException('Order item not found');
    }
    if (orderItem.order.status !== 'DELIVERED' && orderItem.order.status !== 'COMPLETED') {
      throw new BadRequestException('You can only review delivered or completed orders');
    }

    const existing = await this.prisma.review.findUnique({ where: { orderItemId } });
    if (existing != null) {
      throw new ConflictException('You have already reviewed this item');
    }

    try {
      const created = await this.prisma.review.create({
        data: {
          id: newId(),
          userId,
          productId,
          orderId: orderItem.orderId,
          orderItemId,
          rating: dto.rating,
          content,
        },
        include: {
          product: { select: { id: true, name: true, slug: true } },
          user: { select: { id: true, fullName: true } },
          order: { select: { id: true, orderCode: true, status: true } },
        },
      });
      return serialize(created);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('You have already reviewed this item');
      }
      throw e;
    }
  }

  /** Public: paginated reviews for a product, newest first. */
  async listProductReviews(
    productId: string,
    opts: { page?: number; limit?: number } = {},
  ): Promise<{ data: SerializedReview[]; meta: { total: number; page: number; limit: number } }> {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 10));
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where: { productId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          user: { select: { id: true, fullName: true } },
          product: { select: { id: true, name: true, slug: true } },
        },
      }),
      this.prisma.review.count({ where: { productId } }),
    ]);
    return { data: rows.map(serialize), meta: { total, page, limit } };
  }

  /** USER: list own reviews, newest first. */
  async listMyReviews(
    userId: string,
    opts: { page?: number; limit?: number } = {},
  ): Promise<{ data: SerializedReview[]; meta: { total: number; page: number; limit: number } }> {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 10));
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          product: { select: { id: true, name: true, slug: true } },
          order: { select: { id: true, orderCode: true, status: true } },
        },
      }),
      this.prisma.review.count({ where: { userId } }),
    ]);
    return { data: rows.map(serialize), meta: { total, page, limit } };
  }

  /** Product rating summary: average (2 decimals) + count. */
  async productRatingSummary(productId: string): Promise<{ average: string; count: number }> {
    const agg = await this.prisma.review.aggregate({
      where: { productId },
      _avg: { rating: true },
      _count: { rating: true },
    });
    const count = agg._count.rating ?? 0;
    const average = count > 0 ? new Prisma.Decimal(agg._avg.rating ?? 0).toFixed(2) : '0.00';
    return { average, count };
  }
}
