import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { LivestreamsService } from '../livestreams/livestreams.service.js';
import { ShopsService } from '../shops/shops.service.js';
import { COMMENT_RATE_MAX, COMMENT_RATE_WINDOW_SECONDS } from './realtime.constants.js';
import { RealtimeError } from './realtime-error.js';
import { RedisService } from './redis.service.js';

/**
 * Phase 9 — realtime mutation orchestrator.
 * Order of ops per action: persist to MySQL first; only on success update
 * Redis and return the broadcast payload. Persistence failure → throw
 * (gateway sends live:error, nothing is cached or broadcast).
 */
@Injectable()
export class RealtimeService {
  constructor(
    private readonly livestreams: LivestreamsService,
    private readonly redis: RedisService,
    private readonly shops: ShopsService,
  ) {}

  private async requireActorOwnedShop(user: AuthUserPayload, livestreamId: string) {
    const stream = await this.livestreams.requireLivestream(livestreamId);
    if (stream.type === 'SUPER') {
      if (user.role !== 'ADMIN') {
        throw new RealtimeError('FORBIDDEN', 'Only admins can moderate a Super Live.');
      }
      return stream;
    }
    if (user.role !== 'SELLER') {
      throw new RealtimeError('FORBIDDEN', 'Only the shop owner can moderate this livestream.');
    }
    const shop = await this.shops.requireShopByOwnerId(user.userId);
    if (stream.shopId !== shop.id) {
      throw new ForbiddenException('Livestream does not belong to your shop.');
    }
    return stream;
  }

  async joinRoom(livestreamId: string, userId: string) {
    const stream = await this.livestreams.requireLivestream(livestreamId);
    if (stream.status !== 'LIVE') {
      throw new RealtimeError('NOT_LIVE', 'Livestream is not live — join rejected.');
    }
    const viewerCount = await this.redis.addViewer(livestreamId, userId);
    // Best-effort stale-cache repair: only reconcile when Redis has no state yet.
    const cached = await this.redis.getRoomState(livestreamId);
    if (cached.status == null) {
      await this.livestreams.reconcileRoomCache(livestreamId);
    }
    const state = cached.status == null ? await this.redis.getRoomState(livestreamId) : cached;
    return { viewerCount, likeCount: state.likeCount };
  }

  async leaveRoom(livestreamId: string, userId: string): Promise<number | null> {
    return this.redis.removeViewer(livestreamId, userId);
  }

  async sendComment(livestreamId: string, user: AuthUserPayload, content: string, parentId?: string) {
    // Fail-closed: Redis down/unknown → reject, never "let through + log".
    const n = await this.redis.incrRateLimit(livestreamId, user.userId, COMMENT_RATE_WINDOW_SECONDS);
    if (n == null) {
      throw new RealtimeError('RATE_LIMIT_UNAVAILABLE', 'Comment service is temporarily unavailable.');
    }
    if (n > COMMENT_RATE_MAX) {
      throw new RealtimeError('RATE_LIMITED', 'You are commenting too fast. Slow down.');
    }
    // Throws RealtimeError NOT_LIVE / PARENT_MISMATCH on rule violation → no broadcast.
    return this.livestreams.addComment(livestreamId, user.userId, content, parentId);
  }

  async like(livestreamId: string, userId: string) {
    const { alreadyLiked } = await this.livestreams.likeLivestream(livestreamId, userId);
    let count = alreadyLiked ? null : await this.redis.incrLikeCount(livestreamId);
    if (count == null) {
      count = await this.livestreams.countLikes(livestreamId);
      await this.redis.setLikeCount(livestreamId, count);
    }
    return { likeCount: count, alreadyLiked };
  }

  async unlike(livestreamId: string, userId: string) {
    const { wasLiked } = await this.livestreams.unlikeLivestream(livestreamId, userId);
    let count = wasLiked ? await this.redis.decrLikeCount(livestreamId) : null;
    if (count == null) {
      count = await this.livestreams.countLikes(livestreamId);
      await this.redis.setLikeCount(livestreamId, count);
    }
    return { likeCount: count, wasLiked };
  }

  async pinProduct(livestreamId: string, productId: string, user: AuthUserPayload) {
    await this.requireActorOwnedShop(user, livestreamId);
    // Throws NOT_LIVE / NOT_FOUND / FORBIDDEN on rule violation → no broadcast.
    const row = await this.livestreams.pinProduct(livestreamId, productId, user.userId);
    return { productId: row.productId, product: row.product };
  }

  async unpinProduct(livestreamId: string, user: AuthUserPayload) {
    await this.requireActorOwnedShop(user, livestreamId);
    await this.livestreams.unpinProduct(livestreamId);
  }
}
