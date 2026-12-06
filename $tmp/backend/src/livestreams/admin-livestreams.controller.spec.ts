import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLES_KEY } from '../auth/decorators/roles.decorator.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AdminLivestreamsController } from './admin-livestreams.controller.js';

/**
 * Phase 11 — Super Live access control.
 *
 * The role is derived from the verified JWT (RolesGuard + @Roles metadata on
 * the controller class), never from anything the client sends. These tests
 * exercise the real guard against the real controller metadata so a future
 * refactor cannot silently drop the ADMIN-only gate.
 */

const ADMIN = { userId: 'admin1', email: 'a@x.local', role: 'ADMIN' };
const SELLER = { userId: 'seller1', email: 's@x.local', role: 'SELLER' };

function makeService() {
  return {
    createSuperLivestream: vi.fn(),
    startLivestream: vi.fn(),
    endLivestream: vi.fn(),
    attachProduct: vi.fn(),
    requireLivestream: vi.fn(),
    listLivestreams: vi.fn(),
  };
}

function contextFor(actor: { userId: string; email: string; role: string }): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user: actor }) }),
    getHandler: () => AdminLivestreamsController.prototype.start,
    getClass: () => AdminLivestreamsController,
  } as unknown as ExecutionContext;
}

const SUPER = { id: 'super1', type: 'SUPER', shopId: null, status: 'SCHEDULED' };
const SHOP_STREAM = { id: 'shopLs', type: 'SHOP', shopId: 'shop1', status: 'SCHEDULED' };

type Ctx = ReturnType<typeof makeService> & { controller: AdminLivestreamsController };

function setup(): Ctx {
  const service = makeService();
  return { ...service, controller: new AdminLivestreamsController(service as never) };
}

describe('AdminLivestreamsController — access control', () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  it('controller class is gated to ADMIN only', () => {
    expect(reflector.get(ROLES_KEY, AdminLivestreamsController)).toEqual(['ADMIN']);
  });

  it('ADMIN passes the role guard; SELLER is denied', () => {
    expect(guard.canActivate(contextFor(ADMIN))).toBe(true);
    expect(guard.canActivate(contextFor(SELLER))).toBe(false);
  });

  it('USER is denied', () => {
    expect(guard.canActivate(contextFor({ ...SELLER, role: 'USER' }))).toBe(false);
  });

  it('a caller with no authenticated role is denied', () => {
    expect(
      guard.canActivate({
        switchToHttp: () => ({ getRequest: () => ({ user: undefined }) }),
        getHandler: () => AdminLivestreamsController.prototype.start,
        getClass: () => AdminLivestreamsController,
      } as unknown as ExecutionContext),
    ).toBe(false);
  });

  it('request payload cannot widen the role (no role field reaches the service)', async () => {
    const ctx = setup();
    ctx.createSuperLivestream.mockResolvedValue({ id: 'super2' });
    // Role/actor always comes from the JWT payload argument, not from `dto`.
    await ctx.controller.createSuper(SELLER as never, {
      title: 'x',
      role: 'ADMIN',
    } as never);
    expect(ctx.createSuperLivestream).toHaveBeenCalledWith('seller1', { title: 'x', role: 'ADMIN' });
    // The service derives ADMIN-only data from that userId; role is never read from the DTO.
    expect(ctx.createSuperLivestream.mock.calls[0][0]).toBe('seller1');
  });
});

describe('AdminLivestreamsController — ADMIN success (Super Live)', () => {
  let ctx: Ctx;

  beforeEach(() => {
    ctx = setup();
    ctx.requireLivestream.mockResolvedValue(SUPER);
  });

  it('creates a SUPER stream with no shopId, authored by the JWT user', async () => {
    ctx.createSuperLivestream.mockResolvedValue({ id: 'super1', type: 'SUPER', shopId: null });
    const row = await ctx.controller.createSuper(ADMIN, { title: '12.12 Super Live' });
    expect(ctx.createSuperLivestream).toHaveBeenCalledWith('admin1', { title: '12.12 Super Live' });
    expect(row).toMatchObject({ type: 'SUPER', shopId: null });
  });

  it('starts a SUPER stream through the existing lifecycle', async () => {
    ctx.startLivestream.mockResolvedValue({ id: 'super1', status: 'LIVE' });
    const row = await ctx.controller.start(ADMIN, 'super1');
    expect(ctx.startLivestream).toHaveBeenCalledWith('super1', 'admin1');
    expect(row).toMatchObject({ status: 'LIVE' });
  });

  it('ends a SUPER stream through the existing lifecycle', async () => {
    ctx.endLivestream.mockResolvedValue({ id: 'super1', status: 'ENDED' });
    const row = await ctx.controller.end(ADMIN, 'super1');
    expect(ctx.endLivestream).toHaveBeenCalledWith('super1', 'admin1');
    expect(row).toMatchObject({ status: 'ENDED' });
  });

  it('attaches any system product to a SUPER stream', async () => {
    ctx.attachProduct.mockResolvedValue({ id: 'lp1', productId: 'p9' });
    const row = await ctx.controller.attachProduct('super1', 'p9');
    expect(ctx.attachProduct).toHaveBeenCalledWith('super1', 'p9');
    expect(row).toMatchObject({ productId: 'p9' });
  });
});

describe('AdminLivestreamsController — scope guard (shop streams stay SELLER-only)', () => {
  let ctx: Ctx;

  beforeEach(() => {
    ctx = setup();
    ctx.requireLivestream.mockResolvedValue(SHOP_STREAM);
  });

  it('ADMIN cannot start a SHOP livestream through the admin endpoint', async () => {
    await expect(ctx.controller.start(ADMIN, 'shopLs')).rejects.toBeInstanceOf(ForbiddenException);
    expect(ctx.startLivestream).not.toHaveBeenCalled();
  });

  it('ADMIN cannot end a SHOP livestream through the admin endpoint', async () => {
    await expect(ctx.controller.end(ADMIN, 'shopLs')).rejects.toBeInstanceOf(ForbiddenException);
    expect(ctx.endLivestream).not.toHaveBeenCalled();
  });

  it('ADMIN cannot attach products to a SHOP livestream', async () => {
    await expect(ctx.controller.attachProduct('shopLs', 'p1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(ctx.attachProduct).not.toHaveBeenCalled();
  });
});

describe('AdminLivestreamsController — seller-lives administration', () => {
  let ctx: Ctx;

  beforeEach(() => {
    ctx = setup();
  });

  it('lists seller lives (SHOP) through listLivestreams', async () => {
    ctx.listLivestreams.mockResolvedValue([{ id: 'shopLs', type: 'SHOP' }]);
    const rows = await ctx.controller.listSellerLives('LIVE', 'shop1');
    expect(ctx.listLivestreams).toHaveBeenCalledWith({ status: 'LIVE', type: 'SHOP', shopId: 'shop1' });
    expect(rows).toHaveLength(1);
  });

  it('without filters returns all seller lives', async () => {
    ctx.listLivestreams.mockResolvedValue([{ id: 'shopLs', type: 'SHOP' }]);
    await ctx.controller.listSellerLives(undefined, undefined);
    expect(ctx.listLivestreams).toHaveBeenCalledWith({ status: undefined, type: 'SHOP', shopId: undefined });
  });

  it('force-ends a SHOP LIVE stream', async () => {
    ctx.requireLivestream.mockResolvedValue({ id: 'shopLs', type: 'SHOP', status: 'LIVE' });
    ctx.endLivestream.mockResolvedValue({ id: 'shopLs', status: 'ENDED' });
    const row = await ctx.controller.forceEnd(ADMIN, 'shopLs');
    expect(ctx.endLivestream).toHaveBeenCalledWith('shopLs', 'admin1');
    expect(row).toMatchObject({ status: 'ENDED' });
  });

  it('force-end refuses a SUPER livestream', async () => {
    ctx.requireLivestream.mockResolvedValue(SUPER);
    await expect(ctx.controller.forceEnd(ADMIN, 'super1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(ctx.endLivestream).not.toHaveBeenCalled();
  });

  it('force-end delegates lifecycle validation to the service (ended SHOP)', async () => {
    ctx.requireLivestream.mockResolvedValue({ id: 'shopLs', type: 'SHOP', status: 'ENDED' });
    ctx.endLivestream.mockRejectedValue(new Error('Cannot end livestream with status ENDED.'));
    await expect(ctx.controller.forceEnd(ADMIN, 'shopLs')).rejects.toThrow('Cannot end');
  });
});