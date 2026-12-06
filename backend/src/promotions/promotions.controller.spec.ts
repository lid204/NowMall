import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ROLES_KEY } from '../auth/decorators/roles.decorator.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { PromotionsController } from './promotions.controller.js';

describe('PromotionsController — access control', () => {
  const context = (role: string) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ user: { userId: 'actor1', role } }) }),
      getHandler: () => PromotionsController.prototype.create,
      getClass: () => PromotionsController,
    }) as unknown as ExecutionContext;

  it('admin promotion routes are marked ADMIN-only', () => {
    expect(new Reflector().get(ROLES_KEY, PromotionsController)).toEqual(['ADMIN']);
  });

  it('allows ADMIN and denies SELLER/USER with the real role guard', () => {
    const guard = new RolesGuard(new Reflector());
    expect(guard.canActivate(context('ADMIN'))).toBe(true);
    expect(guard.canActivate(context('SELLER'))).toBe(false);
    expect(guard.canActivate(context('USER'))).toBe(false);
  });
});
