import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLES_KEY } from '../auth/decorators/roles.decorator.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AdminLivestreamReportsController } from './admin-livestream-reports.controller.js';
import { LivestreamReportsController } from './livestream-reports.controller.js';

function makeService() {
  return {
    create: vi.fn(),
    list: vi.fn(),
    resolve: vi.fn(),
  };
}

function contextFor(role: string): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user: { userId: 'actor1', role } }) }),
    getHandler: () => AdminLivestreamReportsController.prototype.resolve,
    getClass: () => AdminLivestreamReportsController,
  } as unknown as ExecutionContext;
}

describe('Livestream report controllers', () => {
  let reports: ReturnType<typeof makeService>;

  beforeEach(() => {
    reports = makeService();
  });

  it('submits reports using the authenticated user identity', async () => {
    const controller = new LivestreamReportsController(reports as never);
    reports.create.mockResolvedValue({ id: 'r1' });

    await controller.create(
      { userId: 'viewer1', email: 'viewer@example.test', role: 'USER' },
      'live1',
      { reason: 'OTHER', description: 'Details' },
    );

    expect(reports.create).toHaveBeenCalledWith('live1', 'viewer1', {
      reason: 'OTHER',
      description: 'Details',
    });
  });

  it('keeps admin report routes behind ADMIN role metadata and the real role guard', () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);

    expect(reflector.get(ROLES_KEY, AdminLivestreamReportsController)).toEqual(['ADMIN']);
    expect(guard.canActivate(contextFor('ADMIN'))).toBe(true);
    expect(guard.canActivate(contextFor('SELLER'))).toBe(false);
    expect(guard.canActivate(contextFor('USER'))).toBe(false);
  });

  it('forwards list filters and resolve actor/action to the service', async () => {
    const controller = new AdminLivestreamReportsController(reports as never);
    reports.list.mockResolvedValue([]);
    reports.resolve.mockResolvedValue({ id: 'r1', status: 'RESOLVED' });

    await controller.list({ status: 'PENDING' });
    await controller.resolve(
      { userId: 'admin1', email: 'admin@example.test', role: 'ADMIN' },
      'r1',
      { action: 'FORCE_END' },
    );

    expect(reports.list).toHaveBeenCalledWith('PENDING');
    expect(reports.resolve).toHaveBeenCalledWith('r1', 'admin1', 'FORCE_END');
  });
});
