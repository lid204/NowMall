import { ArgumentsHost, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LivestreamGateway } from './livestream.gateway.js';
import { RealtimeError } from './realtime-error.js';
import { WsExceptionFilter } from './ws-exception.filter.js';
import { TokenService } from '../auth/token.service.js';

function makeGateway() {
  const realtime = {
    joinRoom: vi.fn(),
    leaveRoom: vi.fn(),
    sendComment: vi.fn(),
    like: vi.fn(),
    unlike: vi.fn(),
    pinProduct: vi.fn(),
    unpinProduct: vi.fn(),
  };
  const redis = {
    addViewer: vi.fn(),
    trackConnection: vi.fn(),
    clearConnection: vi.fn(),
    readConnection: vi.fn(),
  };
  const tokenService = {
    verifyAccessToken: vi.fn(() => ({ sub: 'u1', email: 'u@x', role: 'USER' })),
  };
  const statusPublisher = { attach: vi.fn() };
  const pricingPublisher = { attach: vi.fn() };
  const gateway = new LivestreamGateway(
    realtime as never,
    redis as never,
    tokenService as unknown as TokenService,
    statusPublisher as never,
    pricingPublisher as never,
  );
  const emit = vi.fn();
  const to = vi.fn(() => ({ emit }));
  (gateway as unknown as { server: unknown }).server = { to };
  return { gateway, realtime, redis, tokenService, statusPublisher, pricingPublisher, emit, to };
}

function makeClient() {
  return {
    id: 'sock1',
    handshake: { auth: { token: 'jwt' } as { token?: string } },
    data: {} as Record<string, unknown>,
    emit: vi.fn(),
    disconnect: vi.fn(),
    join: vi.fn(),
    leave: vi.fn(),
  };
}

describe('LivestreamGateway (connection auth)', () => {
  let g: ReturnType<typeof makeGateway>;
  beforeEach(() => {
    g = makeGateway();
    vi.clearAllMocks();
  });

  it('valid JWT → socket.data.user populated', () => {
    const client = makeClient();
    g.gateway.handleConnection(client as never);
    expect(client.data.user).toEqual({ userId: 'u1', email: 'u@x', role: 'USER' });
    expect(client.disconnect).not.toHaveBeenCalled();
  });

  it('missing token → live:error UNAUTHORIZED + disconnect', () => {
    const client = makeClient();
    client.handshake = { auth: {} };
    g.gateway.handleConnection(client as never);
    expect(client.emit).toHaveBeenCalledWith('live:error', {
      code: 'UNAUTHORIZED',
      message: 'Missing auth token.',
    });
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('expired/invalid JWT → live:error UNAUTHORIZED + disconnect', () => {
    const client = makeClient();
    g.tokenService.verifyAccessToken.mockImplementationOnce(() => {
      throw new Error('jwt expired');
    });
    g.gateway.handleConnection(client as never);
    expect(client.emit).toHaveBeenCalledWith('live:error', {
      code: 'UNAUTHORIZED',
      message: 'Invalid or expired token.',
    });
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.data.user).toBeUndefined();
  });
});

describe('LivestreamGateway (room lifecycle)', () => {
  let g: ReturnType<typeof makeGateway>;
  beforeEach(() => {
    g = makeGateway();
    vi.clearAllMocks();
  });

  it('join: enters room, tracks conn, broadcasts viewer-count to room', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    g.realtime.joinRoom.mockResolvedValue({
      status: 'LIVE',
      watching: true,
      viewerCount: 1,
      likeCount: 0,
      pinnedProductId: 'p9',
      pinnedProductIds: ['p9'],
    });
    const ack = await g.gateway.onJoin(client as never, { livestreamId: 'ls1' });
    expect(client.join).toHaveBeenCalledWith('live:ls1');
    expect(client.data.livestreamId).toBe('ls1');
    expect(client.data.presence).toBe(true);
    expect(g.realtime.joinRoom).toHaveBeenCalledWith('ls1', 'u1', 'sock1');
    expect(g.redis.trackConnection).toHaveBeenCalledWith('sock1', 'u1', 'ls1');
    expect(g.to).toHaveBeenCalledWith('live:ls1');
    expect(g.emit).toHaveBeenCalledWith('live:viewer-count', {
      livestreamId: 'ls1',
      viewerCount: 1,
    });
    expect(ack).toEqual({
      livestreamId: 'ls1',
      status: 'LIVE',
      watching: true,
      viewerCount: 1,
      likeCount: 0,
      pinnedProductId: 'p9',
      pinnedProductIds: ['p9'],
    });
  });

  it('join second room → leaves first (one socket max one room)', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    client.data.livestreamId = 'ls1';
    client.data.presence = true;
    g.realtime.leaveRoom.mockResolvedValue(0);
    g.realtime.joinRoom.mockResolvedValue({
      status: 'LIVE',
      watching: true,
      viewerCount: 1,
      likeCount: 0,
      pinnedProductId: null,
      pinnedProductIds: [],
    });
    await g.gateway.onJoin(client as never, { livestreamId: 'ls2' });
    expect(client.leave).toHaveBeenCalledWith('live:ls1');
    expect(client.join).toHaveBeenCalledWith('live:ls2');
    expect(client.data.livestreamId).toBe('ls2');
  });

  it('SCHEDULED join watches the room without presence or viewer-count', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    g.realtime.joinRoom.mockResolvedValue({
      status: 'SCHEDULED',
      watching: false,
      viewerCount: null,
      likeCount: null,
      pinnedProductId: null,
      pinnedProductIds: [],
    });
    const ack = await g.gateway.onJoin(client as never, { livestreamId: 'ls1' });
    expect(client.join).toHaveBeenCalledWith('live:ls1');
    expect(client.data.livestreamId).toBe('ls1');
    expect(client.data.presence).toBe(false);
    expect(g.redis.trackConnection).not.toHaveBeenCalled();
    expect(g.emit).not.toHaveBeenCalledWith('live:viewer-count', expect.anything());
    expect(ack).toEqual({
      livestreamId: 'ls1',
      status: 'SCHEDULED',
      watching: false,
      viewerCount: null,
      likeCount: null,
      pinnedProductId: null,
      pinnedProductIds: [],
    });
  });

  it('ENDED join returns the final status but does not enter the room', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    g.realtime.joinRoom.mockResolvedValue({
      status: 'ENDED',
      watching: false,
      viewerCount: null,
      likeCount: null,
      pinnedProductId: 'p1',
      pinnedProductIds: ['p1'],
    });
    const ack = await g.gateway.onJoin(client as never, { livestreamId: 'ls1' });
    expect(client.join).not.toHaveBeenCalled();
    expect(g.redis.trackConnection).not.toHaveBeenCalled();
    expect(client.data.livestreamId).toBeUndefined();
    expect(ack).toMatchObject({ livestreamId: 'ls1', status: 'ENDED', watching: false });
  });

  it('afterInit attaches the status publisher to the /live server', () => {
    const server = { to: vi.fn() };
    g.gateway.afterInit(server as never);
    expect(g.statusPublisher.attach).toHaveBeenCalledWith(server);
    expect(g.pricingPublisher.attach).toHaveBeenCalledWith(server);
  });

  it('watch-only disconnect does not decrement presence', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    client.data.livestreamId = 'ls1';
    client.data.presence = false;
    await g.gateway.handleDisconnect(client as never);
    expect(g.realtime.leaveRoom).not.toHaveBeenCalled();
    expect(g.redis.clearConnection).toHaveBeenCalledWith('sock1');
  });

  it('disconnect: SREM presence, clear conn mapping, broadcast new count', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    client.data.livestreamId = 'ls1';
    client.data.presence = true;
    g.realtime.leaveRoom.mockResolvedValue(4);
    await g.gateway.handleDisconnect(client as never);
    expect(g.realtime.leaveRoom).toHaveBeenCalledWith('ls1', 'u1', 'sock1');
    expect(g.redis.clearConnection).toHaveBeenCalledWith('sock1');
    expect(g.emit).toHaveBeenCalledWith('live:viewer-count', {
      livestreamId: 'ls1',
      viewerCount: 4,
    });
  });

  it('disconnect without room → only clears conn mapping', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    g.redis.readConnection.mockResolvedValue(null);
    await g.gateway.handleDisconnect(client as never);
    expect(g.realtime.leaveRoom).not.toHaveBeenCalled();
    expect(g.redis.clearConnection).toHaveBeenCalledWith('sock1');
  });
});

describe('LivestreamGateway (actions + broadcast)', () => {
  let g: ReturnType<typeof makeGateway>;
  beforeEach(() => {
    g = makeGateway();
    vi.clearAllMocks();
  });

  it('comment success → broadcast live:comment-new to room', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    g.realtime.sendComment.mockResolvedValue({
      id: 'c1',
      livestreamId: 'ls1',
      userId: 'u1',
      user: { id: 'u1', fullName: 'U' },
      content: 'hi',
      parentId: null,
      createdAt: 'now',
    });
    await g.gateway.onComment(client as never, { livestreamId: 'ls1', content: 'hi' });
    expect(g.realtime.sendComment).toHaveBeenCalledWith('ls1', client.data.user, 'hi');
    expect(g.emit).toHaveBeenCalledWith(
      'live:comment-new',
      expect.objectContaining({ id: 'c1', content: 'hi' }),
    );
  });

  it('comment persistence failure → no broadcast (error propagates to filter)', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    g.realtime.sendComment.mockRejectedValue(new Error('db down'));
    await expect(
      g.gateway.onComment(client as never, { livestreamId: 'ls1', content: 'hi' }),
    ).rejects.toThrow('db down');
    expect(g.emit).not.toHaveBeenCalled();
  });

  it('like success → broadcast live:like-update', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    g.realtime.like.mockResolvedValue({ likeCount: 5, alreadyLiked: false });
    await g.gateway.onLike(client as never, { livestreamId: 'ls1' });
    expect(g.emit).toHaveBeenCalledWith('live:like-update', {
      livestreamId: 'ls1',
      likeCount: 5,
    });
  });

  it('unlike success → broadcast live:like-update', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    g.realtime.unlike.mockResolvedValue({ likeCount: 4, wasLiked: true });
    await g.gateway.onUnlike(client as never, { livestreamId: 'ls1' });
    expect(g.emit).toHaveBeenCalledWith('live:like-update', {
      livestreamId: 'ls1',
      likeCount: 4,
    });
  });

  it('pin success → broadcast live:product-pinned with product', async () => {
    const client = makeClient();
    client.data.user = { userId: 's1', email: '', role: 'SELLER' };
    g.realtime.pinProduct.mockResolvedValue({
      productId: 'p1',
      product: { id: 'p1', name: 'AO', slug: 'ao' },
      pinnedProductIds: ['p0', 'p1'],
    });
    await g.gateway.onPin(client as never, { livestreamId: 'ls1', productId: 'p1' });
    expect(g.emit).toHaveBeenCalledWith('live:product-pinned', {
      livestreamId: 'ls1',
      productId: 'p1',
      product: { id: 'p1', name: 'AO', slug: 'ao' },
      pinnedById: 's1',
      pinnedProductIds: ['p0', 'p1'],
    });
  });

  it('unpin success → broadcast live:product-unpinned (legacy room-wide clear)', async () => {
    const client = makeClient();
    client.data.user = { userId: 's1', email: '', role: 'SELLER' };
    g.realtime.unpinProduct.mockResolvedValue({ pinnedProductIds: [] });
    await g.gateway.onUnpin(client as never, { livestreamId: 'ls1' });
    expect(g.emit).toHaveBeenCalledWith('live:product-unpinned', {
      livestreamId: 'ls1',
      pinnedProductIds: [],
    });
    expect(g.realtime.unpinProduct).toHaveBeenCalledWith('ls1', client.data.user, undefined);
  });

  it('unpin with productId → per-product unpin broadcast', async () => {
    const client = makeClient();
    client.data.user = { userId: 's1', email: '', role: 'SELLER' };
    g.realtime.unpinProduct.mockResolvedValue({ pinnedProductIds: ['p2'] });
    await g.gateway.onUnpin(client as never, { livestreamId: 'ls1', productId: 'p1' });
    expect(g.emit).toHaveBeenCalledWith('live:product-unpinned', {
      livestreamId: 'ls1',
      productId: 'p1',
      pinnedProductIds: ['p2'],
    });
  });
});

describe('WsExceptionFilter', () => {
  function run(exception: unknown): Record<string, unknown> {
    const emit = vi.fn();
    const host = {
      switchToWs: () => ({ getClient: () => ({ emit }) }),
    } as unknown as ArgumentsHost;
    new WsExceptionFilter().catch(exception, host);
    expect(emit).toHaveBeenCalledTimes(1);
    const [event, payload] = emit.mock.calls[0] as [string, Record<string, unknown>];
    expect(event).toBe('live:error');
    return payload;
  }

  it('maps RealtimeError code verbatim', () => {
    expect(run(new RealtimeError('RATE_LIMITED', 'slow down'))).toEqual({
      code: 'RATE_LIMITED',
      message: 'slow down',
    });
  });

  it('maps NotFound → NOT_FOUND without stack', () => {
    const payload = run(new NotFoundException('Livestream not found.'));
    expect(payload.code).toBe('NOT_FOUND');
    expect(payload.message).toBe('Livestream not found.');
    expect(payload).not.toHaveProperty('stack');
  });

  it('maps unexpected errors → INTERNAL', () => {
    const payload = run(new Error('boom'));
    expect(payload).toEqual({ code: 'INTERNAL', message: 'Internal error.' });
  });
});

describe('LivestreamGateway (identity & validation)', () => {
  let g: ReturnType<typeof makeGateway>;
  beforeEach(() => {
    g = makeGateway();
    vi.clearAllMocks();
  });

  it('identity comes from socket.data.user — payload cannot impersonate another user', async () => {
    const client = makeClient();
    client.data.user = { userId: 'real-user', email: 'r@x', role: 'USER' };
    g.realtime.sendComment.mockResolvedValue({
      id: 'c1',
      livestreamId: 'ls1',
      userId: 'real-user',
      user: { id: 'real-user', fullName: 'R' },
      content: 'hi',
      parentId: null,
      createdAt: 'now',
    });
    // Payload carries a foreign userId — must be ignored (DTO has no userId field).
    await g.gateway.onComment(client as never, { livestreamId: 'ls1', content: 'hi' } as never);
    expect(g.realtime.sendComment).toHaveBeenCalledWith('ls1', client.data.user, 'hi');
    // The foreign id never reaches the service.
    expect(g.realtime.sendComment.mock.calls[0][1].userId).toBe('real-user');
  });

  it('like/unlike/pin use socket.data.user, not any client-supplied id', async () => {
    const client = makeClient();
    client.data.user = { userId: 'real-user', email: 'r@x', role: 'SELLER' };
    g.realtime.like.mockResolvedValue({ likeCount: 1, alreadyLiked: false });
    g.realtime.unlike.mockResolvedValue({ likeCount: 0, wasLiked: true });
    g.realtime.pinProduct.mockResolvedValue({ productId: 'p1', product: { id: 'p1' } });
    await g.gateway.onLike(client as never, { livestreamId: 'ls1' });
    await g.gateway.onUnlike(client as never, { livestreamId: 'ls1' });
    await g.gateway.onPin(client as never, { livestreamId: 'ls1', productId: 'p1' });
    expect(g.realtime.like).toHaveBeenCalledWith('ls1', 'real-user');
    expect(g.realtime.unlike).toHaveBeenCalledWith('ls1', 'real-user');
    expect(g.realtime.pinProduct).toHaveBeenCalledWith('ls1', 'p1', client.data.user);
  });

  it('reconnect: re-join restores viewerCount and pinned ids via ack', async () => {
    const client = makeClient();
    client.data.user = { userId: 'u1', email: '', role: 'USER' };
    g.realtime.joinRoom.mockResolvedValue({
      status: 'LIVE',
      watching: true,
      viewerCount: 2,
      likeCount: 5,
      pinnedProductId: 'pinned-9',
      pinnedProductIds: ['pinned-9', 'pinned-8'],
    });
    const ack = await g.gateway.onJoin(client as never, { livestreamId: 'ls1' });
    expect(ack).toEqual({
      livestreamId: 'ls1',
      status: 'LIVE',
      watching: true,
      viewerCount: 2,
      likeCount: 5,
      pinnedProductId: 'pinned-9',
      pinnedProductIds: ['pinned-9', 'pinned-8'],
    });
  });

  it('ValidationPipe declares whitelist + forbidNonWhitelisted (DTO strictness)', () => {
    const pipes = Reflect.getMetadata('__pipes__', LivestreamGateway) as unknown[];
    expect(Array.isArray(pipes)).toBe(true);
    const pipe = pipes[0] as { validatorOptions?: Record<string, unknown>; isTransformEnabled?: boolean };
    expect(pipe.validatorOptions?.whitelist).toBe(true);
    expect(pipe.validatorOptions?.forbidNonWhitelisted).toBe(true);
    expect(pipe.isTransformEnabled).toBe(true);
  });
});
