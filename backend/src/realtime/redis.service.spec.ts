import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PASSWORD_RESET_MAX_WRONG_ATTEMPTS,
  PASSWORD_RESET_TTL_SECONDS,
  RedisService,
} from './redis.service.js';

type FakeClient = {
  eval: ReturnType<typeof vi.fn>;
  incr: ReturnType<typeof vi.fn>;
  expire: ReturnType<typeof vi.fn>;
  del: ReturnType<typeof vi.fn>;
};

type ResetState = {
  otp: string | null;
  wrongAttempts: number;
  attemptTtlSeconds: number | null;
};

function makeClient(): FakeClient {
  return {
    eval: vi.fn(),
    incr: vi.fn(),
    expire: vi.fn(),
    del: vi.fn(),
  };
}

/** Minimal JS mirror of the two Lua scripts, enough to assert their behavior. */
function makeScriptedClient(state: ResetState): FakeClient {
  const client = makeClient();
  client.eval.mockImplementation(
    async (
      script: string,
      _numKeys: number,
      _otpKey: string,
      attemptsKey: string,
      firstArg: string,
      secondArg?: string,
      thirdArg?: string,
    ) => {
      if (script.includes("redis.call('SET'")) {
        state.otp = firstArg;
        state.wrongAttempts = 0;
        state.attemptTtlSeconds = Number(secondArg);
        return 1;
      }

      if (state.otp == null) {
        return -1;
      }
      if (state.otp === firstArg) {
        state.otp = null;
        state.wrongAttempts = 0;
        state.attemptTtlSeconds = null;
        return 1;
      }

      state.wrongAttempts += 1;
      if (state.wrongAttempts === 1) {
        state.attemptTtlSeconds = Number(secondArg);
      }
      if (state.wrongAttempts >= Number(thirdArg)) {
        state.otp = null;
        state.wrongAttempts = 0;
        state.attemptTtlSeconds = null;
        return -2;
      }
      expect(attemptsKey).toContain(':attempts');
      return 0;
    },
  );
  return client;
}

function makeService(client: FakeClient | null): RedisService {
  const service = new RedisService();
  if (client != null) {
    (service as unknown as { client: FakeClient }).client = client;
  }
  return service;
}

describe('RedisService password reset', () => {
  const savedPrefix = process.env.REDIS_KEY_PREFIX;

  beforeEach(() => {
    process.env.REDIS_KEY_PREFIX = 'nowmall:';
  });

  afterEach(() => {
    if (savedPrefix === undefined) delete process.env.REDIS_KEY_PREFIX;
    else process.env.REDIS_KEY_PREFIX = savedPrefix;
    vi.restoreAllMocks();
  });

  it('normalizes the email into the prefixed logical password-reset key', () => {
    const service = makeService(null);
    expect(service.passwordResetKey(' USER@Example.com ')).toBe(
      'nowmall:pwd-reset:user@example.com',
    );
  });

  it('stores six-digit OTPs with SET EX and clears the old wrong-attempt counter', async () => {
    const client = makeClient();
    client.eval.mockResolvedValue(1);
    const service = makeService(client);

    await expect(
      service.storePasswordResetOtp(' USER@Example.com ', '012345', PASSWORD_RESET_TTL_SECONDS),
    ).resolves.toBe(true);

    const call = client.eval.mock.calls[0];
    expect(call[0]).toContain("redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])");
    expect(call[0]).toContain("redis.call('DEL', KEYS[2])");
    expect(call[1]).toBe(2);
    expect(call[2]).toBe('nowmall:pwd-reset:user@example.com');
    expect(call[3]).toBe('nowmall:pwd-reset:user@example.com:attempts');
    expect(call[4]).toBe('012345');
    expect(call[5]).toBe(String(PASSWORD_RESET_TTL_SECONDS));
  });

  it('fails closed when SET EX does not confirm success or Redis throws', async () => {
    const client = makeClient();
    client.eval.mockResolvedValueOnce(0);
    const service = makeService(client);

    await expect(service.storePasswordResetOtp('a@example.com', '123456', 600)).resolves.toBe(
      false,
    );

    client.eval.mockRejectedValueOnce(new Error('redis down'));
    await expect(service.storePasswordResetOtp('a@example.com', '123456', 600)).resolves.toBe(
      false,
    );
  });

  it('atomically consumes the right OTP and deletes both keys', async () => {
    const state: ResetState = { otp: '123456', wrongAttempts: 0, attemptTtlSeconds: null };
    const client = makeScriptedClient(state);
    const service = makeService(client);

    await expect(service.consumePasswordResetOtp('a@example.com', '123456')).resolves.toBe(
      'consumed',
    );
    expect(state.otp).toBeNull();
    const script = client.eval.mock.calls[0][0] as string;
    expect(script).toContain("local otp = redis.call('GET', KEYS[1])");
    expect(script).toContain("if otp == ARGV[1] then");
    expect(script).toContain("redis.call('DEL', KEYS[1])");
    expect(script).toContain("redis.call('DEL', KEYS[2])");
  });

  it('keeps the valid OTP after a wrong guess and burns it on the fifth wrong guess', async () => {
    const state: ResetState = { otp: '123456', wrongAttempts: 0, attemptTtlSeconds: null };
    const client = makeScriptedClient(state);
    const service = makeService(client);

    for (let attempt = 1; attempt < PASSWORD_RESET_MAX_WRONG_ATTEMPTS; attempt += 1) {
      await expect(service.consumePasswordResetOtp('a@example.com', '000000')).resolves.toBe(
        'invalid',
      );
      expect(state.otp).toBe('123456');
    }

    await expect(service.consumePasswordResetOtp('a@example.com', '000000')).resolves.toBe(
      'invalid',
    );
    expect(state.otp).toBeNull();

    await expect(service.consumePasswordResetOtp('a@example.com', '123456')).resolves.toBe(
      'invalid',
    );
  });

  it('counts wrong guesses with the OTP TTL and caps them', async () => {
    const state: ResetState = { otp: '123456', wrongAttempts: 0, attemptTtlSeconds: null };
    const client = makeScriptedClient(state);
    const service = makeService(client);

    await service.consumePasswordResetOtp('a@example.com', '000000');

    const call = client.eval.mock.calls[0];
    expect(call[0]).toContain("redis.call('INCR', KEYS[2])");
    expect(call[0]).toContain("redis.call('EXPIRE', KEYS[2], ARGV[2])");
    expect(call[5]).toBe(String(PASSWORD_RESET_TTL_SECONDS));
    expect(call[6]).toBe(String(PASSWORD_RESET_MAX_WRONG_ATTEMPTS));
    expect(state.attemptTtlSeconds).toBe(PASSWORD_RESET_TTL_SECONDS);
  });

  it('reports unavailable without a client or after a Redis failure', async () => {
    await expect(
      makeService(null).consumePasswordResetOtp('a@example.com', '123456'),
    ).resolves.toBe('unavailable');

    const client = makeClient();
    client.eval.mockRejectedValue(new Error('redis down'));
    await expect(
      makeService(client).consumePasswordResetOtp('a@example.com', '123456'),
    ).resolves.toBe('unavailable');
  });

  it('deletes the OTP and its attempt counter together', async () => {
    const client = makeClient();
    client.del.mockResolvedValue(2);
    const service = makeService(client);

    await expect(service.deletePasswordResetOtp(' USER@Example.com ')).resolves.toBe(true);
    expect(client.del).toHaveBeenCalledWith(
      'nowmall:pwd-reset:user@example.com',
      'nowmall:pwd-reset:user@example.com:attempts',
    );
  });

  it('rate-limits requests with INCR and sets the window only on the first hit', async () => {
    const client = makeClient();
    client.incr.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    client.expire.mockResolvedValue(1);
    const service = makeService(client);

    await expect(service.incrPasswordResetRateLimit('a@example.com', 900)).resolves.toBe(1);
    await expect(service.incrPasswordResetRateLimit('a@example.com', 900)).resolves.toBe(2);

    expect(client.incr).toHaveBeenCalledWith('nowmall:pwd-reset:a@example.com:rate');
    expect(client.expire).toHaveBeenCalledTimes(1);
    expect(client.expire).toHaveBeenCalledWith('nowmall:pwd-reset:a@example.com:rate', 900);
  });

  it('returns null from the request throttle when Redis is unavailable', async () => {
    await expect(
      makeService(null).incrPasswordResetRateLimit('a@example.com', 900),
    ).resolves.toBeNull();

    const client = makeClient();
    client.incr.mockRejectedValue(new Error('redis down'));
    await expect(
      makeService(client).incrPasswordResetRateLimit('a@example.com', 900),
    ).resolves.toBeNull();
  });
});
