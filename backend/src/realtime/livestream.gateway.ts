import { Logger, UseFilters, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import type { AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { TokenService } from '../auth/token.service.js';
import { liveRoomName } from './realtime.constants.js';
import { LivestreamStatusPublisher } from './livestream-status.publisher.js';
import { ProductPricingPublisher } from './product-pricing-publisher.js';
import { RealtimeService } from './realtime.service.js';
import { LikeDto, LivestreamRoomDto, PinProductDto, SendCommentDto, SendReplyDto, UnpinProductDto } from './realtime.dto.js';
import { RedisService } from './redis.service.js';
import { WsExceptionFilter } from './ws-exception.filter.js';
import { WsJwtGuard } from './ws-jwt.guard.js';
import { resolveCorsOrigins } from '../config/cors-origin.js';

type AuthedSocket = Socket & {
  data: { user: AuthUserPayload; livestreamId?: string; presence?: boolean };
};

/**
 * Phase 9 — Socket.IO gateway (namespace /live).
 *
 * Auth: handshake.auth.token via WsJwtGuard → socket.data.user.
 * Room: live:{livestreamId} — one socket max one room, auto-leaves old.
 * DTOs validated via global ValidationPipe.
 * Every mutation: MySQL first → Redis → broadcast; failure → live:error only.
 */
@WebSocketGateway({
  namespace: '/live',
  cors: {
    origin: resolveCorsOrigins(),
    credentials: true,
  },
})
@UseGuards(WsJwtGuard)
@UseFilters(WsExceptionFilter)
@UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
export class LivestreamGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(LivestreamGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly realtime: RealtimeService,
    private readonly redis: RedisService,
    private readonly tokenService: TokenService,
    private readonly statusPublisher: LivestreamStatusPublisher,
    private readonly pricingPublisher: ProductPricingPublisher,
  ) {}

  afterInit(server: Server): void {
    // LivestreamsService publishes lifecycle events through this bridge, so
    // the publisher needs the /live server that Nest creates for this gateway.
    this.statusPublisher.attach(server);
    this.pricingPublisher.attach(server);
  }

  /**
   * Handshake auth happens here (guards do not run on connection hooks):
   * token only via handshake.auth.token, invalid/expired → live:error + disconnect.
   */
  handleConnection(client: AuthedSocket): void {
    const token = (client.handshake as { auth?: { token?: string } }).auth?.token;
    if (token == null || token === '') {
      client.emit('live:error', { code: 'UNAUTHORIZED', message: 'Missing auth token.' });
      client.disconnect(true);
      return;
    }
    try {
      const payload = this.tokenService.verifyAccessToken(token);
      client.data.user = { userId: payload.sub, email: payload.email, role: payload.role };
      this.logger.log(`live:connected socket=${client.id} user=${client.data.user.userId}`);
    } catch {
      client.emit('live:error', { code: 'UNAUTHORIZED', message: 'Invalid or expired token.' });
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: AuthedSocket): Promise<void> {
    const user = client.data.user;
    let livestreamId = client.data.livestreamId ?? null;
    // Fallback when this socket was created before the server had Redis state
    // (e.g. after a rolling restart): recover last room from the per-socket mapping.
    if (livestreamId == null) {
      const recovered = await this.redis.readConnection(client.id);
      if (recovered != null) {
        livestreamId = recovered.livestreamId;
      }
    }
    if (livestreamId == null) {
      await this.redis.clearConnection(client.id);
      return;
    }
    const uid = user?.userId ?? (await this.redis.readConnection(client.id))?.userId ?? null;
    if (uid != null && client.data.presence !== false) {
      const count = await this.realtime.leaveRoom(livestreamId, uid, client.id);
      if (count != null) {
        this.server.to(liveRoomName(livestreamId)).emit('live:viewer-count', {
          livestreamId,
          viewerCount: count,
        });
      }
    }
    await this.redis.clearConnection(client.id);
  }

  // ── room ─────────────────────────────────────────────────────────────

  @SubscribeMessage('live:join')
  async onJoin(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() dto: LivestreamRoomDto,
  ): Promise<{
    livestreamId: string;
    status: 'SCHEDULED' | 'LIVE' | 'ENDED';
    watching: boolean;
    viewerCount: number | null;
    likeCount: number | null;
    pinnedProductId: string | null;
    pinnedProductIds: string[] | null;
  }> {
    const user = client.data.user;
    // One room per socket: leave old before entering new (avoids double-count).
    if (client.data.livestreamId != null && client.data.livestreamId !== dto.livestreamId) {
      const prev = client.data.livestreamId;
      await client.leave(liveRoomName(prev));
      if (client.data.presence !== false) {
        const prevCount = await this.realtime.leaveRoom(prev, user.userId, client.id);
        if (prevCount != null) {
          this.server.to(liveRoomName(prev)).emit('live:viewer-count', {
            livestreamId: prev,
            viewerCount: prevCount,
          });
        }
      }
      client.data.presence = undefined;
    }
    const ack = await this.realtime.joinRoom(dto.livestreamId, user.userId, client.id);
    if (ack.status === 'ENDED') {
      // An ended room is not joinable: return the status so the client can
      // render the final state without inflating viewer presence.
      if (client.data.livestreamId === dto.livestreamId) {
        await client.leave(liveRoomName(dto.livestreamId));
        if (client.data.presence === true) {
          await this.realtime.leaveRoom(dto.livestreamId, user.userId, client.id);
        }
      }
      client.data.livestreamId = undefined;
      client.data.presence = undefined;
      await this.redis.clearConnection(client.id);
      return { livestreamId: dto.livestreamId, ...ack };
    }
    await client.join(liveRoomName(dto.livestreamId));
    client.data.livestreamId = dto.livestreamId;
    client.data.presence = ack.watching;
    if (ack.watching) {
      await this.redis.trackConnection(client.id, user.userId, dto.livestreamId);
      this.server.to(liveRoomName(dto.livestreamId)).emit('live:viewer-count', {
        livestreamId: dto.livestreamId,
        viewerCount: ack.viewerCount,
      });
    } else {
      // Watch-only (SCHEDULED): keep the socket in the room for
      // live:status-changed, but do not write presence/connection keys.
      await this.redis.clearConnection(client.id);
    }
    return { livestreamId: dto.livestreamId, ...ack };
  }

  @SubscribeMessage('live:leave')
  async onLeave(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() dto: LivestreamRoomDto,
  ): Promise<void> {
    const user = client.data.user;
    const wasWatching =
      client.data.presence === true && client.data.livestreamId === dto.livestreamId;
    await client.leave(liveRoomName(dto.livestreamId));
    if (client.data.livestreamId === dto.livestreamId) {
      client.data.livestreamId = undefined;
      client.data.presence = undefined;
    }
    if (wasWatching) {
      const count = await this.realtime.leaveRoom(dto.livestreamId, user.userId, client.id);
      if (count != null) {
        this.server.to(liveRoomName(dto.livestreamId)).emit('live:viewer-count', {
          livestreamId: dto.livestreamId,
          viewerCount: count,
        });
      }
    }
    await this.redis.clearConnection(client.id);
  }

  // ── comments ─────────────────────────────────────────────────────────

  @SubscribeMessage('live:comment')
  async onComment(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() dto: SendCommentDto,
  ): Promise<void> {
    const comment = await this.realtime.sendComment(dto.livestreamId, client.data.user, dto.content);
    this.server.to(liveRoomName(dto.livestreamId)).emit('live:comment-new', {
      id: comment.id,
      livestreamId: comment.livestreamId,
      userId: comment.userId,
      user: comment.user,
      content: comment.content,
      parentId: comment.parentId,
      createdAt: comment.createdAt,
    });
  }

  @SubscribeMessage('live:reply')
  async onReply(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() dto: SendReplyDto,
  ): Promise<void> {
    const reply = await this.realtime.sendComment(
      dto.livestreamId,
      client.data.user,
      dto.content,
      dto.parentId,
    );
    this.server.to(liveRoomName(dto.livestreamId)).emit('live:comment-new', {
      id: reply.id,
      livestreamId: reply.livestreamId,
      userId: reply.userId,
      user: reply.user,
      content: reply.content,
      parentId: reply.parentId,
      createdAt: reply.createdAt,
    });
  }

  // ── likes ────────────────────────────────────────────────────────────

  @SubscribeMessage('live:like')
  async onLike(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() dto: LikeDto,
  ): Promise<void> {
    const { likeCount } = await this.realtime.like(dto.livestreamId, client.data.user.userId);
    this.server.to(liveRoomName(dto.livestreamId)).emit('live:like-update', {
      livestreamId: dto.livestreamId,
      likeCount,
    });
  }

  @SubscribeMessage('live:unlike')
  async onUnlike(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() dto: LikeDto,
  ): Promise<void> {
    const { likeCount } = await this.realtime.unlike(dto.livestreamId, client.data.user.userId);
    this.server.to(liveRoomName(dto.livestreamId)).emit('live:like-update', {
      livestreamId: dto.livestreamId,
      likeCount,
    });
  }

  // ── pin ──────────────────────────────────────────────────────────────

  @SubscribeMessage('live:pin-product')
  async onPin(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() dto: PinProductDto,
  ): Promise<void> {
    const { productId, product, pinnedProductIds } = await this.realtime.pinProduct(
      dto.livestreamId,
      dto.productId,
      client.data.user,
    );
    // Legacy clients read `productId`/`product`; multi-pin clients read
    // `pinnedProductIds`. Both fields always travel together.
    this.server.to(liveRoomName(dto.livestreamId)).emit('live:product-pinned', {
      livestreamId: dto.livestreamId,
      productId,
      product,
      pinnedById: client.data.user.userId,
      pinnedProductIds,
    });
  }

  @SubscribeMessage('live:unpin-product')
  async onUnpin(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() dto: UnpinProductDto,
  ): Promise<void> {
    const { pinnedProductIds } = await this.realtime.unpinProduct(
      dto.livestreamId,
      client.data.user,
      dto.productId,
    );
    // `productId` present → per-product unpin; absent → legacy clear-all.
    this.server.to(liveRoomName(dto.livestreamId)).emit('live:product-unpinned', {
      livestreamId: dto.livestreamId,
      ...(dto.productId != null ? { productId: dto.productId } : {}),
      pinnedProductIds,
    });
  }
}
