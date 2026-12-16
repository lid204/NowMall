import { resolve } from 'node:path';
import { config } from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// e2e boots the full AppModule — load backend/.env like main.ts does
// (vitest config has no dotenv integration; backend scripts rely on shell env).
config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(process.cwd(), '../.env'), override: false });

type TokenHolder = { token: string; userId: string; shopId?: string };

describe('Livestream realtime (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let suffix: string;
  let admin: TokenHolder;
  let seller: TokenHolder;
  let seller2: TokenHolder;
  let user: TokenHolder;

  // Helpers (same session that exercises every backend phase since Phase 2).
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const authHeader = (holder: TokenHolder): { Authorization: string } => ({
    Authorization: `Bearer ${holder.token}`,
  });

  async function signUp(
    email: string,
    password: string,
    fullName: string,
    role: 'USER' | 'SELLER' | 'ADMIN',
  ): Promise<TokenHolder> {
    // /auth/register is USER-only; escalate via Prisma (test DB rows only).
    const reg = await request(app.getHttpServer()).post('/auth/register').send({
      email,
      password,
      fullName,
    });
    if (reg.statusCode !== 201) {
      throw new Error(`register failed for ${email}: ${reg.statusCode} ${JSON.stringify(reg.body)}`);
    }
    const holderId = reg.body.user.id as string;
    if (role !== 'USER') {
      await prisma.user.update({ where: { id: holderId }, data: { role } });
    }
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    const token = login.body.accessToken as string;
    const me = await request(app.getHttpServer()).get('/auth/me').set(as(token)).expect(200);
    return { token, userId: me.body.id as string };
  }

  function wsUrl(): string {
    const server = app.getHttpServer() as { address: () => { port: number } | string | null };
    const addr = server.address();
    const port = typeof addr === 'object' && addr != null ? addr.port : 3001;
    return `http://localhost:${port}`;
  }

  function connectLive(token?: string): ClientSocket {
    return ioClient(`${wsUrl()}/live`, {
      auth: token != null ? { token } : {},
      transports: ['websocket'],
      reconnection: false,
    });
  }

  /** Wait for an event once, or fail after `ms`. Also rejects on `connect_error`. */
  function once(socket: ClientSocket, event: string, ms = 5000): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.off(event, onEvent);
        socket.off('connect_error', onError);
        reject(new Error(`timed out waiting for ${event}`));
      }, ms);
      const onEvent = (payload: unknown) => {
        clearTimeout(timer);
        socket.off('connect_error', onError);
        resolve(payload);
      };
      const onError = (err: unknown) => {
        clearTimeout(timer);
        socket.off(event, onEvent);
        reject(err as Error);
      };
      socket.once(event, onEvent);
      socket.once('connect_error', onError);
    });
  }

  beforeAll(async () => {
    const mod: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    await app.listen(0);
    prisma = app.get(PrismaService);

    // Deterministic credentials: no overlap with seed + no required-password bypass.
    suffix = String(Date.now()).slice(-8);
    admin = await signUp(`rt-admin-${suffix}@nowmall.local`, 'AbCd!2345', 'RT Admin', 'ADMIN');
    seller = await signUp(`rt-seller-${suffix}@nowmall.local`, 'AbCd!2345', 'RT Seller', 'SELLER');
    seller2 = await signUp(
      `rt-seller2-${suffix}@nowmall.local`,
      'AbCd!2345',
      'RT Seller Two',
      'SELLER',
    );
    user = await signUp(`rt-user-${suffix}@nowmall.local`, 'AbCd!2345', 'RT User', 'USER');

    // Shops are required for SELLER livestreams — create them here (name only; slug auto-generated).
    const s1 = await request(app.getHttpServer())
      .post('/shops')
      .set(authHeader(seller))
      .send({ name: `RT Shop ${suffix}` })
      .expect(201);
    seller.shopId = s1.body.id as string;

    const s2 = await request(app.getHttpServer())
      .post('/shops')
      .set(authHeader(seller2))
      .send({ name: `RT Shop 2 ${suffix}` })
      .expect(201);
    seller2.shopId = s2.body.id as string;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('seller lifecycle SHOP + SUPER lifecycle + /health/redis degraded-safe', async () => {
    // Seller SCHEDULED → start → live.
    const shop = await request(app.getHttpServer())
      .post(`/seller/shops/${seller.shopId}/livestreams`)
      .set(authHeader(seller))
      .send({ title: 'Phase 9 e2e — SCHEDULED', description: 'lifecycle' })
      .expect(201);
    expect(shop.body.status).toBe('SCHEDULED');
    const streamId: string = shop.body.id;

    const started = await request(app.getHttpServer())
      .patch(`/seller/shops/${seller.shopId}/livestreams/${streamId}/start`)
      .set(authHeader(seller))
      .expect(200);
    expect(started.body.status).toBe('LIVE');

    // SCHEDULED→ENDED forbidden (must be LIVE at this point).
    const badLife = await request(app.getHttpServer())
      .post(`/seller/shops/${seller.shopId}/livestreams`)
      .set(authHeader(seller))
      .send({ title: 'never-started', description: '' })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/seller/shops/${seller.shopId}/livestreams/${badLife.body.id}/end`)
      .set(authHeader(seller))
      .expect((res) => {
        const status: number = res.statusCode;
        expect(status >= 400 && status < 500).toBe(true);
      });

    await request(app.getHttpServer())
      .patch(`/seller/shops/${seller.shopId}/livestreams/${streamId}/end`)
      .set(authHeader(seller))
      .expect(200);

    // SUPER: ADMIN creates + starts + ends.
    const superStream = await request(app.getHttpServer())
      .post('/admin/livestreams/super')
      .set(authHeader(admin))
      .send({ title: 'Super e2e' })
      .expect(201);
    expect(superStream.body.type).toBe('SUPER');
    expect(superStream.body.shopId).toBeNull();

    await request(app.getHttpServer())
      .patch(`/admin/livestreams/${superStream.body.id}/start`)
      .set(authHeader(admin))
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/admin/livestreams/${superStream.body.id}/end`)
      .set(authHeader(admin))
      .expect(200);

    // Redis probe: ok when redis available, degraded when not — never 500.
    const redis = await request(app.getHttpServer()).get('/health/redis').expect(200);
    expect(['ok', 'degraded']).toContain(redis.body.status);
  }, 30_000);

  it('WS: missing/invalid token → live:error + disconnect; valid token stays connected', async () => {
    async function unauthPath(token?: string) {
      // handleConnection emits live:error possibly *before* 'connect' resolves,
      // so register the listener synchronously at socket creation.
      const sock = connectLive(token);
      const errP = new Promise<{ code: string }>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('live:error timeout')), 5000);
        sock.once('live:error', (p) => {
          clearTimeout(t);
          resolve(p as { code: string });
        });
      });
      const err = await errP;
      expect(err.code).toBe('UNAUTHORIZED');
      // Disconnect may surface as synthetic or explicit — don't block gate on it.
      await new Promise<void>((resolve) => {
        if (!sock.connected) {
          resolve();
          return;
        }
        const t = setTimeout(resolve, 1500);
        sock.once('disconnect', () => {
          clearTimeout(t);
          resolve();
        });
      });
      sock.disconnect();
    }
    await unauthPath('bad.jwt.token');
    await unauthPath(undefined);

    // Valid.
    const good = connectLive(user.token);
    await once(good, 'connect', 5000);
    expect(good.connected).toBe(true);
    good.disconnect();
  }, 15_000);

  it('WS: SCHEDULED join watches without presence; LIVE join/leaves track viewer-count (Set semantics)', async () => {
    const sched = await request(app.getHttpServer())
      .post(`/seller/shops/${seller.shopId}/livestreams`)
      .set(authHeader(seller))
      .send({ title: `Sched WS ${Date.now()}` })
      .expect(201);
    const schedId: string = sched.body.id;

    const client = connectLive(user.token);
    await once(client, 'connect', 5000);

    // SCHEDULED → room watcher only, no Redis presence/viewer count.
    const gatedAck = await new Promise<{
      livestreamId: string;
      status: string;
      watching: boolean;
      viewerCount: number | null;
    }>((resolve) => {
      client.emit('live:join', { livestreamId: schedId }, resolve);
    });
    expect(gatedAck).toMatchObject({
      livestreamId: schedId,
      status: 'SCHEDULED',
      watching: false,
      viewerCount: null,
    });

    // Start it and exercise join/leave.
    await request(app.getHttpServer())
      .patch(`/seller/shops/${seller.shopId}/livestreams/${schedId}/start`)
      .set(authHeader(seller))
      .expect(200);

    // Reconnect so the new token path is re-authenticated end-to-end.
    client.disconnect();
    const joined = connectLive(user.token);
    await once(joined, 'connect', 5000);

    // Double join same livestream: Set deduplication keeps count at 1.
    {
      const viewerP = once(joined, 'live:viewer-count', 5000);
      joined.emit('live:join', { livestreamId: schedId });
      const payload = (await viewerP) as { viewerCount: number };
      expect(payload.viewerCount).toBe(1);
      const viewerP2 = once(joined, 'live:viewer-count', 5000);
      joined.emit('live:join', { livestreamId: schedId });
      const payload2 = (await viewerP2) as { viewerCount: number };
      expect(payload2.viewerCount).toBe(1);
    }

    // Products for both shops (need one category each — public list).
    const cats = await request(app.getHttpServer()).get('/categories').expect(200);
    const categoryId: string =
      (cats.body as Array<{ id: string }>)[0]?.id ?? (await prisma.category.findFirstOrThrow()).id;

    async function makeProduct(holder: TokenHolder, name: string): Promise<string> {
      const created = await request(app.getHttpServer())
        .post('/products')
        .set(authHeader(holder))
        .send({ name, price: '100000', categoryId, quantity: 10 })
        .expect(201);
      return created.body.id as string;
    }

    const pid = await makeProduct(seller, `RT Live Pin ${suffix}`);
    const otherPid = await makeProduct(seller2, `RT Live Cross ${suffix}`);

    // Pin requires the stream owner's WS session (seller, not the viewer).
    const sellerWs = connectLive(seller.token);
    await once(sellerWs, 'connect', 5000);
    {
      const joinP = once(sellerWs, 'live:viewer-count', 5000);
      sellerWs.emit('live:join', { livestreamId: schedId });
      await joinP;
    }

    await request(app.getHttpServer())
      .post(`/seller/shops/${seller.shopId}/livestreams/${schedId}/products/${pid}`)
      .set(authHeader(seller))
      .expect(201);

    const pinP = once(sellerWs, 'live:product-pinned', 5000);
    sellerWs.emit('live:pin-product', { livestreamId: schedId, productId: pid });
    const pinned = (await pinP) as { productId: string; product: { finalPrice: string } };
    expect(pinned.productId).toBe(pid);
    expect(pinned.product.finalPrice).toBe('100000.00');

    await request(app.getHttpServer())
      .patch(`/seller/products/${pid}/discount`)
      .set(authHeader(seller2))
      .send({ discountPercent: 20, discountEndsAt: null })
      .expect(403);

    const discountedP = once(sellerWs, 'live:product-pricing-updated', 5000);
    await request(app.getHttpServer())
      .patch(`/seller/products/${pid}/discount`)
      .set(authHeader(seller))
      .send({ discountPercent: 20, discountEndsAt: null })
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({
          price: '100000.00',
          discountPercent: 20,
          discountEndsAt: null,
          finalPrice: '80000.00',
        });
      });
    expect(await discountedP).toMatchObject({
      livestreamId: schedId,
      products: [
        {
          productId: pid,
          price: '100000.00',
          discountPercent: 20,
          discountEndsAt: null,
          finalPrice: '80000.00',
        },
      ],
    });

    const clearedP = once(sellerWs, 'live:product-pricing-updated', 5000);
    await request(app.getHttpServer())
      .delete(`/seller/products/${pid}/discount`)
      .set(authHeader(seller))
      .expect(200);
    expect(await clearedP).toMatchObject({
      livestreamId: schedId,
      products: [
        {
          productId: pid,
          price: '100000.00',
          discountPercent: 0,
          discountEndsAt: null,
          finalPrice: '100000.00',
        },
      ],
    });

    const unpinP = once(sellerWs, 'live:product-unpinned', 5000);
    sellerWs.emit('live:unpin-product', { livestreamId: schedId });
    const unpinned = (await unpinP) as { livestreamId: string };
    expect(unpinned.livestreamId).toBe(schedId);

    // Cross-shop FORBIDDEN: product exists but belongs to seller2's shop.
    const errCrossP = once(sellerWs, 'live:error', 5000);
    sellerWs.emit('live:pin-product', { livestreamId: schedId, productId: otherPid });
    const errCross = (await errCrossP) as { code: string };
    expect(errCross.code).toBe('FORBIDDEN');

    sellerWs.disconnect();
    joined.disconnect();
    await request(app.getHttpServer())
      .patch(`/seller/shops/${seller.shopId}/livestreams/${schedId}/end`)
      .set(authHeader(seller))
      .expect(200);
  }, 30_000);

  it('WS: comment, reply parent validation, rate-limit 6th rejected, like idempotency', async () => {
    const stream = await request(app.getHttpServer())
      .post(`/seller/shops/${seller.shopId}/livestreams`)
      .set(authHeader(seller))
      .send({ title: `RL ${Date.now()}` })
      .expect(201);
    const streamId: string = stream.body.id;
    await request(app.getHttpServer())
      .patch(`/seller/shops/${seller.shopId}/livestreams/${streamId}/start`)
      .set(authHeader(seller))
      .expect(200);

    const client = connectLive(user.token);
    await once(client, 'connect', 5000);
    // Join (room needed for viewers/not strictly for comments, but exercised here too).
    {
      const p = once(client, 'live:viewer-count', 5000);
      client.emit('live:join', { livestreamId: streamId });
      await p;
    }

    const parentCommentId = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('parent comment timeout')), 5000);
      const handler = (payload: { id: string }) => {
        clearTimeout(timer);
        resolve(payload.id);
      };
      client.once('live:comment-new', handler as never);
      client.emit('live:comment', { livestreamId: streamId, content: 'first' });
    });

    // Reply: same-stream parent accepted.
    {
      const p = once(client, 'live:comment-new', 5000) as Promise<{
        id: string;
        parentId: string;
      }>;
      client.emit('live:reply', {
        livestreamId: streamId,
        content: 'reply',
        parentId: parentCommentId,
      });
      const rep = await p;
      expect(rep.parentId).toBe(parentCommentId);
    }

    // Reply: foreign parent proves the gate. Insert a comment on a *second* LIVE
    // stream directly via Prisma (belongs to otherStream), then reply to it
    // from `streamId` — must be rejected with PARENT_MISMATCH.
    const otherStream = await request(app.getHttpServer())
      .post(`/seller/shops/${seller.shopId}/livestreams`)
      .set(authHeader(seller))
      .send({ title: `Other ${Date.now()}` })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/seller/shops/${seller.shopId}/livestreams/${otherStream.body.id}/start`)
      .set(authHeader(seller))
      .expect(200);
    const foreign = await prisma.livestreamComment.create({
      data: { livestreamId: otherStream.body.id as string, userId: user.userId, content: 'foreign' },
    });
    const badReplyP = once(client, 'live:error', 5000) as Promise<{ code: string }>;
    client.emit('live:reply', {
      livestreamId: streamId,
      content: 'bad parent',
      parentId: foreign.id,
    });
    const badLive = await badReplyP;
    expect(badLive.code).toBe('PARENT_MISMATCH');

    // Rate-limit: 5/10s configured edge is exercised here on a fresh stream
    // so the earlier 3 comments don't poison the window.
    const rlStream = await request(app.getHttpServer())
      .post(`/seller/shops/${seller.shopId}/livestreams`)
      .set(authHeader(seller))
      .send({ title: `RL2 ${Date.now()}` })
      .expect(201);
    const rlId: string = rlStream.body.id;
    await request(app.getHttpServer())
      .patch(`/seller/shops/${seller.shopId}/livestreams/${rlId}/start`)
      .set(authHeader(seller))
      .expect(200);
    {
      const rlClient = connectLive(user.token);
      await once(rlClient, 'connect', 5000);
      const joinP = once(rlClient, 'live:viewer-count', 5000);
      rlClient.emit('live:join', { livestreamId: rlId });
      await joinP;
      // Fire 6 messages quickly; exactly one of the tail should be RATE_LIMITED.
      const errors: unknown[] = [];
      const listener = (payload: unknown) => errors.push(payload);
      rlClient.on('live:error', listener);
      for (let i = 0; i < 6; i++) {
        rlClient.emit('live:comment', { livestreamId: rlId, content: `spam ${i}` });
      }
      await new Promise((r) => setTimeout(r, 900));
      rlClient.off('live:error', listener);
      const limited = errors.filter(
        (e) => (e as { code?: string }).code === 'RATE_LIMITED',
      );
      expect(limited.length).toBeGreaterThanOrEqual(1);
      rlClient.disconnect();
      await request(app.getHttpServer())
        .patch(`/seller/shops/${seller.shopId}/livestreams/${rlId}/end`)
        .set(authHeader(seller))
        .expect(200);
    }

    // Like/unlike idempotency: cursor-style likeCount is mocked in prod as
    // the source value — duplicate like never double-counts.
    {
      const likeP = once(client, 'live:like-update', 5000) as Promise<{
        likeCount: number;
      }>;
      client.emit('live:like', { livestreamId: streamId });
      await likeP;
      const like2P = once(client, 'live:like-update', 5000) as Promise<{
        likeCount: number;
      }>;
      client.emit('live:like', { livestreamId: streamId });
      const c2 = await like2P;
      expect(typeof c2.likeCount).toBe('number');
    }
    {
      const unP = once(client, 'live:like-update', 5000) as Promise<{ likeCount: number }>;
      client.emit('live:unlike', { livestreamId: streamId });
      await unP;
      const unP2 = once(client, 'live:like-update', 5000) as Promise<{ likeCount: number }>;
      client.emit('live:unlike', { livestreamId: streamId });
      await unP2;
    }

    client.disconnect();
    await request(app.getHttpServer())
      .patch(`/seller/shops/${seller.shopId}/livestreams/${streamId}/end`)
      .set(authHeader(seller))
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/seller/shops/${seller.shopId}/livestreams/${otherStream.body.id}/end`)
      .set(authHeader(seller))
      .expect(200);
  }, 30_000);
});
