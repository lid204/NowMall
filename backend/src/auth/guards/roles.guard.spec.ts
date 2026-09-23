import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { RolesGuard } from './roles.guard.js';

function createContext(user?: { userId: string; email: string; role: string }) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let reflector: Reflector;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  it('allows when no roles required', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    expect(guard.canActivate(createContext(undefined))).toBe(true);
  });

  it('denies when user missing but roles required', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['ADMIN']);
    expect(guard.canActivate(createContext(undefined))).toBe(false);
  });

  it('allows ADMIN for [ADMIN, SELLER]', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['ADMIN', 'SELLER']);
    expect(
      guard.canActivate(
        createContext({ userId: '1', email: 'a@x.com', role: 'ADMIN' }),
      ),
    ).toBe(true);
  });

  it('denies USER for [ADMIN]', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['ADMIN']);
    expect(
      guard.canActivate(
        createContext({ userId: '1', email: 'u@x.com', role: 'USER' }),
      ),
    ).toBe(false);
  });

  it('distinguishes USER / SELLER / ADMIN', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['SELLER']);
    expect(
      guard.canActivate(
        createContext({ userId: '1', email: 's@x.com', role: 'SELLER' }),
      ),
    ).toBe(true);
    expect(
      guard.canActivate(
        createContext({ userId: '1', email: 'u@x.com', role: 'USER' }),
      ),
    ).toBe(false);
    expect(
      guard.canActivate(
        createContext({ userId: '1', email: 'a@x.com', role: 'ADMIN' }),
      ),
    ).toBe(false);
  });
});
