import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { serializeProductWithPricing } from '../products/product-pricing.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeError } from '../realtime/realtime-error.js';
import { REDIS_STREAM_TTL_SECONDS } from '../realtime/realtime.constants.js';
import { LivestreamStatusPublisher } from '../realtime/livestream-status.publisher.js';
import { RedisService } from '../realtime/redis.service.js';
import { UserEventsPublisher } from '../user-events/user-events.publisher.js';
import type { CreateLivestreamDto } from './dto/create-livestream.dto.js';

const VALID_TRANSITIONS: Record<string, string[]> = {
  SCHEDULED: ['LIVE'],
  LIVE: ['ENDED'],
  ENDED: [],
};

function assertTransition(from: string, to: 'LIVE' | 'ENDED', action: string): void {
  const allowed = VALID_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    throw new UnprocessableEntityException(`Cannot ${action} livestream with status ${from}.`);
  }
}

/**
 * Phase 9 — Livestream persistence foundation. MySQL is source of truth.
 * Every mutation updates MySQL first; Redis only mirrors ephemeral state.
 */
@Injectable()
export class LivestreamsService {
  private readonly logger = new Logger(LivestreamsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly notifications: NotificationsService,
    private readonly userEvents: UserEventsPublisher,
    private readonly statusPublisher: LivestreamStatusPublisher,
  ) {}

  // ── queries ──────────────────────────────────────────────────────────

  listLivestreams(opts: { status?: string; type?: string; shopId?: string } = {}) {
    return this.prisma.livestream.findMany({
      where: {
        ...(opts.status != null ? { status: opts.status as never } : {}),
        ...(opts.type != null ? { type: opts.type as never } : {}),
        ...(opts.shopId != null ? { shopId: opts.shopId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        shop: { select: { id: true, name: true, slug: true } },
        products: {
          where: { isPinned: true },
          take: 1,
          include: { product: { select: { id: true, name: true, slug: true } } },
        },
      },
    });
  }

  async getLivestreamById(id: string) {
    const stream = await this.prisma.livestream.findUnique({
      where: { id },
      include: {
        shop: { select: { id: true, name: true, slug: true } },
        products: {
          include: {
            product: {
              include: {
                images: { orderBy: { sortOrder: 'asc' } },
                inventory: true,
              },
            },
          },
        },
      },
    });
    if (stream == null) return null;
    const now = new Date();
    return {
      ...stream,
      products: stream.products.map((entry) => ({
        ...entry,
        product: serializeProductWithPricing(entry.product, now),
      })),
    };
  }

  async requireLivestream(id: string) {
    const stream = await this.prisma.livestream.findUnique({
      where: { id },
      include: { shop: { select: { id: true } } },
    });
    if (stream == null) {
      throw new NotFoundException('Livestream not found.');
    }
    return stream;
  }

  // ── lifecycle ────────────────────────────────────────────────────────

  async createShopLivestream(shopId: string, sellerUserId: string, dto: CreateLivestreamDto) {
    return this.prisma.livestream.create({
      data: {
        type: 'SHOP',
        shopId,
        title: dto.title,
        description: dto.description,
        status: 'SCHEDULED',
        ...(dto.scheduledAt != null ? { scheduledAt: new Date(dto.scheduledAt) } : {}),
        createdById: sellerUserId,
      },
    });
  }

  async createSuperLivestream(adminUserId: string, dto: CreateLivestreamDto) {
    return this.prisma.livestream.create({
      data: {
        type: 'SUPER',
        shopId: null,
        title: dto.title,
        description: dto.description,
        status: 'SCHEDULED',
        ...(dto.scheduledAt != null ? { scheduledAt: new Date(dto.scheduledAt) } : {}),
        createdById: adminUserId,
      },
    });
  }

  async startLivestream(id: string, actorUserId: string) {
    const stream = await this.requireLivestream(id);
    assertTransition(stream.status, 'LIVE', 'start');
    // Ownership is enforced by the controller layer (requireShopByOwnerId / role check).
    // This service does not re-check it — keeps the invariant in one place.
    void actorUserId;
    const updated = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.livestream.updateMany({
        where: { id, status: 'SCHEDULED' },
        data: { status: 'LIVE', startedAt: new Date() },
      });
      if (changed.count !== 1) {
        throw new UnprocessableEntityException('Cannot start livestream because its status changed.');
      }
      const live = await tx.livestream.findUniqueOrThrow({ where: { id } });
      const notification = await this.notifications.createGlobalPromo(
        'Livestream vừa bắt đầu',
        live.title,
        `/livestreams/${id}`,
        tx,
        'BUYER_AND_SELLER',
      );
      return { live, notification };
    });
    this.userEvents.publishRoleNotification(
      ['USER', 'SELLER'],
      this.userEvents.notificationEvent(updated.notification),
    );
    await this.redis.setRoomState(id, { status: 'LIVE' });
    // Post-commit, best-effort: sockets must never roll back durable state.
    this.statusPublisher.publish({
      livestreamId: id,
      status: 'LIVE',
      startedAt: updated.live.startedAt?.toISOString() ?? null,
      endedAt: null,
    });
    return updated.live;
  }

  async endLivestream(id: string, actorUserId: string) {
    const stream = await this.requireLivestream(id);
    assertTransition(stream.status, 'ENDED', 'end');
    void actorUserId;
    const updated = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.livestream.updateMany({
        where: { id, status: 'LIVE' },
        data: { status: 'ENDED', endedAt: new Date() },
      });
      if (changed.count !== 1) {
        throw new UnprocessableEntityException('Cannot end livestream because its status changed.');
      }
      return tx.livestream.findUniqueOrThrow({ where: { id } });
    });
    await this.redis.setRoomState(id, { status: 'ENDED' });
    await this.redis.expireStreamKeys(id, REDIS_STREAM_TTL_SECONDS);
    this.statusPublisher.publish({
      livestreamId: id,
      status: 'ENDED',
      startedAt: updated.startedAt?.toISOString() ?? null,
      endedAt: updated.endedAt?.toISOString() ?? null,
    });
    return updated;
  }

  // ── comments ─────────────────────────────────────────────────────────

  async addComment(livestreamId: string, userId: string, content: string, parentId?: string) {
    // Stream must exist (FK + clear error); LIVE gate applies only to join per plan.
    await this.requireLivestream(livestreamId);
    if (parentId != null) {
      const parent = await this.prisma.livestreamComment.findUnique({ where: { id: parentId } });
      if (parent == null || parent.livestreamId !== livestreamId) {
        throw new RealtimeError(
          'PARENT_MISMATCH',
          'Reply target must belong to the same livestream.',
        );
      }
    }
    try {
      return await this.prisma.livestreamComment.create({
        data: { livestreamId, userId, content, parentId: parentId ?? null },
        include: { user: { select: { id: true, fullName: true } } },
      });
    } catch (err) {
      // Invalid FK (e.g. unknown livestreamId under race): map to the same error the
      // pre-check would have produced. Don't leak Prisma internals.
      const code = (err as { code?: string }).code;
      if (code === 'P2003') {
        throw new RealtimeError('NOT_FOUND', 'Livestream not found.');
      }
      throw err;
    }
  }

  // ── likes (idempotent) ───────────────────────────────────────────────

  async likeLivestream(livestreamId: string, userId: string): Promise<{ alreadyLiked: boolean }> {
    await this.requireLivestream(livestreamId);
    const existing = await this.prisma.livestreamLike.findUnique({
      where: { livestreamId_userId: { livestreamId, userId } },
    });
    if (existing != null) {
      return { alreadyLiked: true };
    }
    try {
      await this.prisma.livestreamLike.create({ data: { livestreamId, userId } });
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'P2002') {
        return { alreadyLiked: true };
      }
      // FK violation under race (livestream deleted mid-like)
      if (code === 'P2003') {
        throw new NotFoundException('Livestream not found.');
      }
      throw err;
    }
    return { alreadyLiked: false };
  }

  async unlikeLivestream(livestreamId: string, userId: string): Promise<{ wasLiked: boolean }> {
    try {
      await this.prisma.livestreamLike.delete({
        where: { livestreamId_userId: { livestreamId, userId } },
      });
      return { wasLiked: true };
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'P2025') {
        return { wasLiked: false };
      }
      throw err;
    }
  }

  async countLikes(livestreamId: string): Promise<number> {
    return this.prisma.livestreamLike.count({ where: { livestreamId } });
  }

  // ── products + pin ───────────────────────────────────────────────────

  async attachProduct(livestreamId: string, productId: string) {
    const existing = await this.prisma.livestreamProduct.findUnique({
      where: { livestreamId_productId: { livestreamId, productId } },
    });
    if (existing != null) {
      return existing;
    }
    try {
      return await this.prisma.livestreamProduct.create({ data: { livestreamId, productId } });
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'P2002') {
        // Race with concurrent attach — fetch the winner as a defensive measure
        // in case the P2002 came from a different unique constraint.
        const winner = await this.prisma.livestreamProduct.findUnique({
          where: { livestreamId_productId: { livestreamId, productId } },
        });
        if (winner != null) {
          return winner;
        }
      }
      throw err;
    }
  }

  async pinProduct(livestreamId: string, productId: string, pinnedById: string) {
    const stream = await this.requireLivestream(livestreamId);
    // Ensure product exists + belongs to the stream's shop (SHOP guard).
    // For SUPER streams there is no shop restriction.
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (product == null) {
      throw new NotFoundException('Product not found.');
    }
    if (stream.type === 'SHOP' && stream.shopId != null && product.shopId !== stream.shopId) {
      throw new ForbiddenException('Product does not belong to this shop.');
    }
    const attached =
      (await this.prisma.livestreamProduct.findUnique({
        where: { livestreamId_productId: { livestreamId, productId } },
      })) ??
      (await this.prisma.livestreamProduct.create({ data: { livestreamId, productId } }));
    // Multi-pin: pinning ADDS to the pinned set — other pins stay pinned.
    await this.prisma.livestreamProduct.update({
      where: { id: attached.id },
      data: { isPinned: true, pinnedAt: new Date(), pinnedById },
    });
    const pinnedIds = await this.listPinnedIds(livestreamId);
    await this.redis.setRoomState(livestreamId, {
      pinnedProductId: pinnedIds[0] ?? null,
      pinnedProductIds: pinnedIds,
    });
    const pinned = await this.prisma.livestreamProduct.findUniqueOrThrow({
      where: { id: attached.id },
      include: {
        product: {
          include: {
            images: { orderBy: { sortOrder: 'asc' } },
            inventory: true,
          },
        },
      },
    });
    return {
      ...pinned,
      product: serializeProductWithPricing(pinned.product),
    };
  }

  /**
   * Unpin. With a `productId` only that product is unpinned; without one the
   * whole room's pins are cleared (legacy room-wide behaviour, kept for old
   * clients). Returns the remaining pinned product ids.
   */
  async unpinProduct(livestreamId: string, productId?: string): Promise<string[]> {
    if (productId != null) {
      await this.prisma.livestreamProduct.updateMany({
        where: { livestreamId, productId, isPinned: true },
        data: { isPinned: false, pinnedAt: null, pinnedById: null },
      });
    } else {
      await this.prisma.livestreamProduct.updateMany({
        where: { livestreamId, isPinned: true },
        data: { isPinned: false, pinnedAt: null, pinnedById: null },
      });
    }
    const pinnedIds = await this.listPinnedIds(livestreamId);
    await this.redis.setRoomState(livestreamId, {
      pinnedProductId: pinnedIds[0] ?? null,
      pinnedProductIds: pinnedIds,
    });
    return pinnedIds;
  }

  /** MySQL is the source of truth for the pinned set (insertion order). */
  async listPinnedIds(livestreamId: string): Promise<string[]> {
    const rows = await this.prisma.livestreamProduct.findMany({
      where: { livestreamId, isPinned: true },
      select: { productId: true },
      orderBy: { pinnedAt: 'asc' },
    });
    return rows.map((r) => r.productId);
  }

  /** Reconcile MySQL truth back into Redis on join (repairs stale cache). */
  async reconcileRoomCache(livestreamId: string): Promise<void> {
    try {
      const [stream, likeCount, pinnedRows] = await Promise.all([
        this.prisma.livestream.findUnique({ where: { id: livestreamId } }),
        this.prisma.livestreamLike.count({ where: { livestreamId } }),
        this.prisma.livestreamProduct.findMany({
          where: { livestreamId, isPinned: true },
          select: { productId: true },
          orderBy: { pinnedAt: 'asc' },
        }),
      ]);
      if (stream == null) {
        return;
      }
      const pinnedIds = pinnedRows.map((r) => r.productId);
      await this.redis.setRoomState(livestreamId, {
        status: stream.status,
        likeCount,
        pinnedProductId: pinnedIds[0] ?? null,
        pinnedProductIds: pinnedIds,
      });
      await this.redis.setLikeCount(livestreamId, likeCount);
    } catch (err) {
      this.logger.warn(`reconcileRoomCache(${livestreamId}) failed: ${(err as Error).message}`);
    }
  }
}
