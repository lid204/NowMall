import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as bcrypt from 'bcrypt';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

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
  updatePasswordHash: vi.fn(),
  toSafeUser: vi.fn(),
});

const makeTokenService = () => ({
  signAccessToken: vi.fn(() => 'access.jwt'),
  signRefreshToken: vi.fn(() => 'refresh.jwt'),
  verifyAccessToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
});

const makeRedis = () => ({
  incrPasswordResetRateLimit: vi.fn(),
  storePasswordResetOtp: vi.fn(),
  consumePasswordResetOtp: vi.fn(),
  deletePasswordResetOtp: vi.fn(),
});

const makeMail = () => ({
  isConfigured: vi.fn(),
  isStrictDeliveryRequired: vi.fn(),
  sendPasswordResetOtp: vi.fn(),
});

describe('AuthService', () => {
  let service: InstanceType<typeof import('./auth.service.js').AuthService>;
  let users: ReturnType<typeof makeUsersService>;
  let tokens: ReturnType<typeof makeTokenService>;
  let redis: ReturnType<typeof makeRedis>;
  let mail: ReturnType<typeof makeMail>;

  beforeEach(async () => {
    vi.clearAllMocks();
    users = makeUsersService();
    tokens = makeTokenService();
    redis = makeRedis();
    mail = makeMail();
    const { AuthService } = await import('./auth.service.js');
    service = new AuthService(
      users as never,
      tokens as never,
      redis as never,
      mail as never,
    );
  });

  function prepareForgot(): void {
    users.findByEmail.mockResolvedValue(userFixture);
    redis.incrPasswordResetRateLimit.mockResolvedValue(1);
    redis.storePasswordResetOtp.mockResolvedValue(true);
    redis.deletePasswordResetOtp.mockResolvedValue(true);
    mail.isConfigured.mockReturnValue(true);
    mail.isStrictDeliveryRequired.mockReturnValue(false);
    mail.sendPasswordResetOtp.mockResolvedValue(undefined);
  }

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

  it('changePassword: verifies the current password then stores only the new hash', async () => {
    users.requireActiveById.mockResolvedValue(userFixture);
    mockedBcrypt.compare.mockResolvedValue(true as never);
    mockedBcrypt.hash.mockResolvedValue('new-hash' as never);
    users.updatePasswordHash.mockResolvedValue({ ...userFixture, passwordHash: 'new-hash' });

    const result = await service.changePassword('u1', 'Password123', 'NewPassword456');

    expect(mockedBcrypt.compare).toHaveBeenCalledWith('Password123', 'stored-hash');
    expect(mockedBcrypt.hash).toHaveBeenCalledWith('NewPassword456', 10);
    expect(users.updatePasswordHash).toHaveBeenCalledWith('u1', 'new-hash');
    expect(result.message).toContain('thành công');
  });

  it('changePassword: rejects a wrong current password in Vietnamese without hashing', async () => {
    users.requireActiveById.mockResolvedValue(userFixture);
    mockedBcrypt.compare.mockResolvedValue(false as never);

    await expect(
      service.changePassword('u1', 'WrongPass99', 'NewPassword456'),
    ).rejects.toThrow(new BadRequestException('Mật khẩu hiện tại không đúng.'));
    expect(mockedBcrypt.hash).not.toHaveBeenCalled();
    expect(users.updatePasswordHash).not.toHaveBeenCalled();
  });

  it('forgotPassword: stores a six-digit OTP and mails it without returning devOtp', async () => {
    prepareForgot();
    const result = await service.forgotPassword(' USER@Example.com ');

    expect(users.findByEmail).toHaveBeenCalledWith('user@example.com');
    expect(redis.incrPasswordResetRateLimit).toHaveBeenCalledWith('user@example.com', 900);
    const otp = redis.storePasswordResetOtp.mock.calls[0][1] as string;
    expect(otp).toMatch(/^\d{6}$/);
    expect(redis.storePasswordResetOtp).toHaveBeenCalledWith('user@example.com', otp, 600);
    expect(mail.sendPasswordResetOtp).toHaveBeenCalledWith('user@example.com', otp, 10);
    expect(result).not.toHaveProperty('devOtp');
  });

  it('forgotPassword: non-strict fallback returns the same OTP and skips mail', async () => {
    prepareForgot();
    mail.isConfigured.mockReturnValue(false);
    mail.isStrictDeliveryRequired.mockReturnValue(false);

    const result = await service.forgotPassword('user@example.com');
    const otp = redis.storePasswordResetOtp.mock.calls[0][1] as string;

    expect(result.devOtp).toBe(otp);
    expect(result.message).toContain('SMTP');
    expect(mail.sendPasswordResetOtp).not.toHaveBeenCalled();
  });

  it('forgotPassword: strict mode without SMTP fails before storing an OTP', async () => {
    prepareForgot();
    mail.isConfigured.mockReturnValue(false);
    mail.isStrictDeliveryRequired.mockReturnValue(true);

    await expect(service.forgotPassword('user@example.com')).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(redis.storePasswordResetOtp).not.toHaveBeenCalled();
  });

  it('forgotPassword: throttles repeated requests', async () => {
    prepareForgot();
    redis.incrPasswordResetRateLimit.mockResolvedValue(6);

    await expect(service.forgotPassword('user@example.com')).rejects.toThrow(HttpException);
    expect(redis.storePasswordResetOtp).not.toHaveBeenCalled();
  });

  it('forgotPassword: missing or inactive accounts are rejected', async () => {
    users.findByEmail.mockResolvedValue(null);
    await expect(service.forgotPassword('ghost@example.com')).rejects.toThrow(
      NotFoundException,
    );
    expect(redis.storePasswordResetOtp).not.toHaveBeenCalled();
  });

  it('forgotPassword: a failed Redis store never sends mail', async () => {
    prepareForgot();
    redis.storePasswordResetOtp.mockResolvedValue(false);

    await expect(service.forgotPassword('user@example.com')).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(mail.sendPasswordResetOtp).not.toHaveBeenCalled();
  });

  it('forgotPassword: SMTP failure cleans up the stored OTP', async () => {
    prepareForgot();
    mail.sendPasswordResetOtp.mockRejectedValue(new Error('smtp down'));

    await expect(service.forgotPassword('user@example.com')).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(redis.deletePasswordResetOtp).toHaveBeenCalledWith('user@example.com');
  });

  it('resetPassword: consumes OTP once before hashing and updating the hash', async () => {
    users.findByEmail.mockResolvedValue(userFixture);
    redis.consumePasswordResetOtp.mockResolvedValue('consumed');
    mockedBcrypt.hash.mockResolvedValue('reset-hash' as never);
    users.updatePasswordHash.mockResolvedValue({ ...userFixture, passwordHash: 'reset-hash' });

    const result = await service.resetPassword(
      ' USER@Example.com ',
      '012345',
      'NewPassword456',
    );

    expect(users.findByEmail).toHaveBeenCalledWith('user@example.com');
    expect(redis.consumePasswordResetOtp).toHaveBeenCalledWith('user@example.com', '012345');
    expect(mockedBcrypt.hash).toHaveBeenCalledWith('NewPassword456', 10);
    expect(users.updatePasswordHash).toHaveBeenCalledWith('u1', 'reset-hash');
    expect(redis.consumePasswordResetOtp.mock.invocationCallOrder[0]).toBeLessThan(
      users.updatePasswordHash.mock.invocationCallOrder[0],
    );
    expect(result.message).toContain('thành công');
  });

  it('resetPassword: invalid OTP and unknown user share a 400 message', async () => {
    users.findByEmail.mockResolvedValue(userFixture);
    redis.consumePasswordResetOtp.mockResolvedValue('invalid');

    await expect(
      service.resetPassword('user@example.com', '000000', 'NewPassword456'),
    ).rejects.toThrow(new BadRequestException('Mã OTP không hợp lệ hoặc đã hết hạn.'));
    expect(mockedBcrypt.hash).not.toHaveBeenCalled();
    expect(users.updatePasswordHash).not.toHaveBeenCalled();

    redis.consumePasswordResetOtp.mockClear();
    users.findByEmail.mockResolvedValue(null);
    await expect(
      service.resetPassword('ghost@example.com', '000000', 'NewPassword456'),
    ).rejects.toThrow(new BadRequestException('Mã OTP không hợp lệ hoặc đã hết hạn.'));
    expect(redis.consumePasswordResetOtp).not.toHaveBeenCalled();
  });

  it('resetPassword: Redis outage is a service failure, not a bad OTP', async () => {
    users.findByEmail.mockResolvedValue(userFixture);
    redis.consumePasswordResetOtp.mockResolvedValue('unavailable');

    await expect(
      service.resetPassword('user@example.com', '000000', 'NewPassword456'),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(users.updatePasswordHash).not.toHaveBeenCalled();
  });

  it('resetPassword: DB failure after consumption is surfaced without restoring the OTP', async () => {
    users.findByEmail.mockResolvedValue(userFixture);
    redis.consumePasswordResetOtp.mockResolvedValue('consumed');
    mockedBcrypt.hash.mockResolvedValue('reset-hash' as never);
    users.updatePasswordHash.mockRejectedValue(new Error('db down'));

    await expect(
      service.resetPassword('user@example.com', '123456', 'NewPassword456'),
    ).rejects.toThrow('db down');
    expect(redis.consumePasswordResetOtp).toHaveBeenCalledTimes(1);
    expect(redis.storePasswordResetOtp).not.toHaveBeenCalled();
  });
});
