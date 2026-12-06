import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as bcrypt from 'bcrypt';
import { ConflictException, UnauthorizedException } from '@nestjs/common';

vi.mock('bcrypt', () => ({
  default: {},
  hash: vi.fn(async () => 'mocked-hash'),
  compare: vi.fn(),
}));

const mockedBcrypt = bcrypt as unknown as { compare: ReturnType<typeof vi.fn>; hash: ReturnType<typeof vi.fn> };

const userFixture = {
  id: 'u1',
  email: 'user@example.com',
  passwordHash: 'stored-hash',
  fullName: 'Nguyen Van A',
  role: 'USER' as const,
  isActive: true,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
};

const makeUsersService = () => ({
  findByEmail: vi.fn(),
  findById: vi.fn(),
  create: vi.fn(),
  requireActiveById: vi.fn(),
  toSafeUser: vi.fn(),
});

const makeTokenService = () => ({
  signAccessToken: vi.fn(() => 'access.jwt'),
  signRefreshToken: vi.fn(() => 'refresh.jwt'),
  verifyAccessToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
});

describe('AuthService', () => {
  let service: InstanceType<typeof import('./auth.service.js').AuthService>;
  let users: ReturnType<typeof makeUsersService>;
  let tokens: ReturnType<typeof makeTokenService>;

  beforeEach(async () => {
    vi.clearAllMocks();
    users = makeUsersService();
    tokens = makeTokenService();
    const { AuthService } = await import('./auth.service.js');
    service = new AuthService(users as never, tokens as never);
  });

  it('register: creates user with default USER role', async () => {
    users.findByEmail.mockResolvedValue(null);
    users.create.mockResolvedValue(userFixture);

    const result = await service.register({
      email: 'USER@Example.com ',
      password: 'Password123',
      fullName: '  Nguyen Van A  ',
    });

    expect(users.findByEmail).toHaveBeenCalledWith('user@example.com');
    expect(users.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'user@example.com',
        fullName: '  Nguyen Van A  ',
        role: 'USER',
      }),
    );
    expect(result).not.toHaveProperty('passwordHash');
    expect(result.role).toBe('USER');
  });

  it('register: rejects duplicate email', async () => {
    users.findByEmail.mockResolvedValue(userFixture);

    await expect(
      service.register({
        email: 'user@example.com',
        password: 'Password123',
        fullName: 'Nguyen Van A',
      }),
    ).rejects.toThrow(ConflictException);
    expect(users.create).not.toHaveBeenCalled();
  });

  it('login: returns tokens for valid credentials', async () => {
    mockedBcrypt.compare.mockResolvedValue(true as never);
    users.findByEmail.mockResolvedValue({ ...userFixture, isActive: true });

    const result = await service.login({ email: 'user@example.com', password: 'Password123' });

    expect(mockedBcrypt.compare).toHaveBeenCalledWith('Password123', 'stored-hash');
    expect(result.accessToken).toBe('access.jwt');
    expect(result.refreshToken).toBe('refresh.jwt');
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('login: rejects wrong password with UnauthorizedException', async () => {
    mockedBcrypt.compare.mockResolvedValue(false as never);
    users.findByEmail.mockResolvedValue(userFixture);

    await expect(
      service.login({ email: 'user@example.com', password: 'WrongPass99' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('login: rejects unknown email with UnauthorizedException', async () => {
    users.findByEmail.mockResolvedValue(null);
    await expect(
      service.login({ email: 'ghost@example.com', password: 'Password123' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('login: rejects inactive account with UnauthorizedException', async () => {
    mockedBcrypt.compare.mockResolvedValue(true as never);
    users.findByEmail.mockResolvedValue({ ...userFixture, isActive: false });

    await expect(
      service.login({ email: 'user@example.com', password: 'Password123' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('refresh: rejects invalid refresh token', async () => {
    tokens.verifyRefreshToken.mockImplementation(() => {
      throw new Error('invalid');
    });

    await expect(
      service.refresh({ refreshToken: 'invalid.token.here' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('refresh: issues new tokens for valid refresh token', async () => {
    tokens.verifyRefreshToken.mockReturnValue({
      sub: 'u1',
      email: 'user@example.com',
      role: 'USER',
    });
    users.requireActiveById.mockResolvedValue(userFixture);

    const result = await service.refresh({ refreshToken: 'valid.refresh.jwt' });

    expect(result.accessToken).toBe('access.jwt');
    expect(result.refreshToken).toBe('refresh.jwt');
  });

  it('me: returns current user without passwordHash', async () => {
    users.requireActiveById.mockResolvedValue(userFixture);

    const result = await service.me('u1');

    expect(result).not.toHaveProperty('passwordHash');
    expect(result.id).toBe('u1');
  });

  it('verifyPassword: accepts the current password without issuing tokens or exposing the hash', async () => {
    users.requireActiveById.mockResolvedValue(userFixture);
    mockedBcrypt.compare.mockResolvedValue(true as never);

    const result = await service.verifyPassword('u1', 'Password123');

    expect(users.requireActiveById).toHaveBeenCalledWith('u1');
    expect(mockedBcrypt.compare).toHaveBeenCalledWith('Password123', 'stored-hash');
    expect(result).toEqual({ verified: true });
    expect(tokens.signAccessToken).not.toHaveBeenCalled();
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('verifyPassword: rejects a wrong password with a generic 401', async () => {
    users.requireActiveById.mockResolvedValue(userFixture);
    mockedBcrypt.compare.mockResolvedValue(false as never);

    await expect(service.verifyPassword('u1', 'WrongPass99')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('verifyPassword: maps an inactive or missing account to the same 401', async () => {
    users.requireActiveById.mockRejectedValue(new Error('not active'));

    await expect(service.verifyPassword('u1', 'Password123')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockedBcrypt.compare).not.toHaveBeenCalled();
  });
});
