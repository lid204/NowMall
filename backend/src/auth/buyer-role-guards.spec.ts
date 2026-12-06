import type { ExecutionContext, Type } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { ROLES_KEY } from '../auth/decorators/roles.decorator.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CartController } from '../cart/cart.controller.js';
import { CheckoutController } from '../checkout/checkout.controller.js';
import { OrdersController } from '../orders/orders.controller.js';
import { PaymentsController } from '../payments/payments.controller.js';
import { ReturnsController } from '../returns/returns.controller.js';

type ActorRole = 'USER' | 'SELLER' | 'ADMIN';

function contextFor(controller: Type<unknown>, role: ActorRole): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        user: { userId: `${role.toLowerCase()}-1`, email: `${role.toLowerCase()}@example.test`, role },
      }),
    }),
    getHandler: () => controller.prototype,
    getClass: () => controller,
  } as unknown as ExecutionContext;
}

describe('buyer-only controller authorization', () => {
  const reflector = new Reflector();
  const guard = new RolesGuard(reflector);

  for (const controller of [
    CartController,
    CheckoutController,
    OrdersController,
    ReturnsController,
  ]) {
    it(`${controller.name} allows USER and denies SELLER/ADMIN`, () => {
      expect(reflector.get(ROLES_KEY, controller)).toEqual(['USER']);
      expect(guard.canActivate(contextFor(controller, 'USER'))).toBe(true);
      expect(guard.canActivate(contextFor(controller, 'SELLER'))).toBe(false);
      expect(guard.canActivate(contextFor(controller, 'ADMIN'))).toBe(false);
    });
  }

  it('PaymentsController buyer methods are USER-only while dev-finalize keeps service authorization', () => {
    const methodRoles = reflector.get(
      ROLES_KEY,
      PaymentsController.prototype.create,
    );
    expect(methodRoles).toEqual(['USER']);
    expect(reflector.get(ROLES_KEY, PaymentsController.prototype.list)).toEqual(['USER']);
    expect(reflector.get(ROLES_KEY, PaymentsController.prototype.detail)).toEqual(['USER']);
    expect(reflector.get(ROLES_KEY, PaymentsController.prototype.cancel)).toEqual(['USER']);
    expect(
      reflector.get(ROLES_KEY, PaymentsController.prototype.devFinalize),
    ).toBeUndefined();
  });
});
