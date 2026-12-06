import { ForbiddenException, Injectable } from '@nestjs/common';
import { RealtimeError } from './realtime-error.js';
import { RedisService } from './redis.service.js';
import { LivestreamsService } from '../livestreams/livestreams.service.js';
import { ShopsService } from '../shops/shops.service.js';
import { COMMENT_RATE_MAX, COMMENT_RATE_WINDOW_SECONDS } from './realtime.constants.js';
import type { AuthUserPayload } from '../auth/decorators/current-user.decorator.js';

type LivestreamComment = Awaited<
  ReturnType<LivestreamsService['addComment']>
>;

@Injectable()
export class RealtimeService {
  constructor(
    private readonly livestreams: LivestreamsService,
    private readonly redis: RedisService,
    private readonly shops: ShopsService,
  ) {}

  /**
   * Phase D1 — MySQL is the source of truth for lifecycle status.
   * Every realtime mutation resolves the stream here and refuses anything
   * that is not LIVE. Redis room state is never used for this decision.
   */
  private async requireLiveStream(livestreamId: string) {
    const stream = await this.livestreams.requireLivestream(livestreamId);
    if (stream.status !== 'LIVE') {
      throw new RealtimeError('NOT_LIVE', 'Livestream is not live — action rejected.');
    }
    return stream;
  }

  private async requireActorOwnedShop(user: AuthUserPayload, livestreamId: string) {
    const stream = await this.livestreams.requireLivestream(livestreamId);
    if (stream.type === 'SUPER') {
      if (user.role !== 'ADMIN') {
        throw new RealtimeError('FORBIDDEN', 'Only admins can moderate a Super Live.');
      }
      return stream;
    }
    if (user.role !== 'SELLER') {
      throw new RealtimeError('FORBIDDEN', 'Only the owning seller can moderate this livestream.');
    }
    const shop = await this.shops.requireShopByOwnerId(user.userId);
    if (stream.shopId !== shop.id) {
      throw new ForbiddenException('Livestream does not belong to your shop.');
    }
    return stream;
  }

  // ── rooms ───────────────────────────────────────────────────────────

  async joinRoom(
    livestreamId: string,
    userId: string,
    socketId?: string,
  ): Promise<{
    status: 'SCHEDULED' | 'LIVE' | 'ENDED';
    watching: boolean;
    viewerCount: number | null;
    likeCount: number | null;
    pinnedProductId: string | null;
    pinnedProductIds: string[] | null;
  }> {
    const stream = await this.livestreams.requireLivestream(livestreamId);
    if (stream.status !== 'LIVE') {
      // A SCHEDULED/ENDED room is status-watch only: the socket may receive
      // lifecycle broadcasts, but it is never counted as a viewer.
      const pinnedProductIds = await this.livestreams.listPinnedIds(livestreamId);
      return {
        status: stream.status,
        watching: false,
        viewerCount: null,
        likeCount: null,
        pinnedProductId: pinnedProductIds[0] ?? null,
        pinnedProductIds,
      };
    }
    // SADD socket + SADD unique userId in one step: multi-tab joins bump the
    // socket SET only; viewerCount is SCARD of the userId SET (unique users).
    const viewerCount =
      socketId != null
        ? await this.redis.addPresence(livestreamId, userId, socketId)
        : await this.redis.addViewer(livestreamId, userId);
    const cached = await this.redis.getRoomState(livestreamId);
    // Reconcile when the cached status is missing OR the pinned list is stale
    // (null means the cache predates multi-pin or was evicted).
    if (cached.status == null || cached.pinnedProductIds == null) {
      await this.livestreams.reconcileRoomCache(livestreamId);
    }
    const state =
      cached.status == null || cached.pinnedProductIds == null
        ? await this.redis.getRoomState(livestreamId)
        : cached;
    return {
      status: 'LIVE',
      watching: true,
      viewerCount,
      likeCount: state.likeCount,
      pinnedProductId: state.pinnedProductId,
      pinnedProductIds: state.pinnedProductIds,
    };
  }

  async leaveRoom(
    livestreamId: string,
    userId: string,
    socketId?: string,
  ): Promise<number | null> {
    if (socketId != null) {
      // Atomic SREM socket; userId leaves the viewer SET only on last tab.
      return this.redis.removePresence(livestreamId, userId, socketId);
    }
    return this.redis.removeViewer(livestreamId, userId);
  }

  // ── comments ────────────────────────────────────────────────────────

  async sendComment(
    livestreamId: string,
    user: AuthUserPayload,
    content: string,
    parentId?: string,
  ): Promise<LivestreamComment> {
    await this.requireLiveStream(livestreamId);
    const n = await this.redis.incrRateLimit(
      livestreamId,
      user.userId,
      COMMENT_RATE_WINDOW_SECONDS,
    );
    if (n == null) {
      throw new RealtimeError('RATE_LIMIT_UNAVAILABLE', 'Comment service is temporarily unavailable.');
    }
    if (n > COMMENT_RATE_MAX) {
      throw new RealtimeError('RATE_LIMITED', 'Too many comments — slow down.');
    }
    return this.livestreams.addComment(livestreamId, user.userId, content, parentId);
  }

  // ── likes ───────────────────────────────────────────────────────────

  async like(
    livestreamId: string,
    userId: string,
  ): Promise<{ likeCount: number; alreadyLiked: boolean }> {
    await this.requireLiveStream(livestreamId);
    const { alreadyLiked } = await this.livestreams.likeLivestream(livestreamId, userId);
    let count: number | null = alreadyLiked
      ? null
      : await this.redis.incrLikeCount(livestreamId);
    if (count == null) {
      count = await this.livestreams.countLikes(livestreamId);
      await this.redis.setLikeCount(livestreamId, count);
    }
    return { likeCount: count, alreadyLiked };
  }

  async unlike(
    livestreamId: string,
    userId: string,
  ): Promise<{ likeCount: number; wasLiked: boolean }> {
    await this.requireLiveStream(livestreamId);
    const { wasLiked } = await this.livestreams.unlikeLivestream(livestreamId, userId);
    let count: number | null = wasLiked
      ? await this.redis.decrLikeCount(livestreamId)
      : null;
    if (count == null) {
      count = await this.livestreams.countLikes(livestreamId);
      await this.redis.setLikeCount(livestreamId, count);
    }
    return { likeCount: count, wasLiked };
  }

  // ── product pin ─────────────────────────────────────────────────────

  async pinProduct(
    livestreamId: string,
    productId: string,
    user: AuthUserPayload,
  ): Promise<{ productId: string; product: unknown; pinnedProductIds: string[] }> {
    const stream = await this.requireActorOwnedShop(user, livestreamId);
    if (stream.status !== 'LIVE') {
      throw new RealtimeError('NOT_LIVE', 'Livestream is not live — pin rejected.');
    }
    const row = await this.livestreams.pinProduct(livestreamId, productId, user.userId);
    const pinnedProductIds = await this.livestreams.listPinnedIds(livestreamId);
    return { productId: row.productId, product: row.product, pinnedProductIds };
  }

  async unpinProduct(
    livestreamId: string,
    user: AuthUserPayload,
    productId?: string,
  ): Promise<{ pinnedProductIds: string[] }> {
    const stream = await this.requireActorOwnedShop(user, livestreamId);
    if (stream.status !== 'LIVE') {
      throw new RealtimeError('NOT_LIVE', 'Livestream is not live — unpin rejected.');
    }
    const pinnedProductIds = await this.livestreams.unpinProduct(livestreamId, productId);
    return { pinnedProductIds };
  }
}
