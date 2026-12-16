import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Redis } from 'ioredis';

export const PASSWORD_RESET_TTL_SECONDS = 600;
export const PASSWORD_RESET_MAX_WRONG_ATTEMPTS = 5;

function redisHost(): string {
  return process.env.REDIS_HOST ?? 'localhost';
}

function redisPort(): number {
  const raw = process.env.REDIS_PORT;
  const parsed = raw != null ? Number(raw) : 6379;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 6379;
}

function keyPrefix(): string {
  return process.env.REDIS_KEY_PREFIX ?? 'nowmall:';
}

/**
 * Phase 9 — Redis wrapper for livestream ephemeral state.
 *
 * Ephemeral only: viewer presence, viewer count, room state cache,
 * like-count cache, comment rate-limit, socket→room mapping.
 * MySQL stays the source of truth for everything persisted.
 *
 * Every command is guarded: if Redis is down, reads return null and
 * writes are skipped (logged), so Redis can never crash the backend.
 * The one exception is comment rate-limit, where an unknown counter
 * means the caller must REJECT (fail-closed) — see `incrRateLimit`.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private unavailable = false;

  onModuleInit(): void {
    try {
      this.client = new Redis({
        host: redisHost(),
        port: redisPort(),
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        retryStrategy: (times: number) => Math.min(times * 200, 2000),
      });
      this.client.on('error', (err: Error) => {
        this.unavailable = true;
        this.logger.warn(`Redis error: ${err.message}`);
      });
      this.client.on('ready', () => {
        this.unavailable = false;
        this.logger.log('Redis connected');
      });
      void this.client.connect().catch((err: Error) => {
        this.unavailable = true;
        this.logger.warn(`Redis unavailable at init: ${err.message}`);
      });
    } catch (err) {
      this.unavailable = true;
      this.logger.warn(`Redis init failed: ${(err as Error).message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client != null) {
      try {
        this.client.removeAllListeners();
        await this.client.quit();
      } catch {
        // best effort on shutdown
      }
      this.client = null;
    }
  }

  /** Raw health probe for /health/redis. */
  async ping(): Promise<'ok' | 'degraded'> {
    if (this.client == null || this.unavailable) {
      return 'degraded';
    }
    try {
      const pong = await this.client.ping();
      return pong === 'PONG' ? 'ok' : 'degraded';
    } catch {
      return 'degraded';
    }
  }

  isAvailable(): boolean {
    return this.client != null && !this.unavailable;
  }

  // ── key builders (prefix nowmall:live:{id}:...) ─────────────────────

  liveViewersKey(livestreamId: string): string {
    return `${keyPrefix()}live:${livestreamId}:viewers`;
  }

  liveStateKey(livestreamId: string): string {
    return `${keyPrefix()}live:${livestreamId}:state`;
  }

  liveLikeCountKey(livestreamId: string): string {
    return `${keyPrefix()}live:${livestreamId}:like:count`;
  }

  liveRateLimitKey(livestreamId: string, userId: string): string {
    return `${keyPrefix()}live:${livestreamId}:comment:rl:${userId}`;
  }

  connKey(socketId: string): string {
    return `${keyPrefix()}live:conn:${socketId}`;
  }

  /** Per-user socket SET key (multi-tab presence, Phase D3). */
  liveUserSocketsKey(livestreamId: string, userId: string): string {
    return `${keyPrefix()}live:${livestreamId}:user:${userId}:sockets`;
  }

  // ── atomic unique-user presence (multi-tab, Phase F4) ─────────────────

  /**
   * Atomically records a socket and its unique viewer identity. The room count
   * comes from the user-id SET, so opening more tabs never increases it.
   */
  async addPresence(livestreamId: string, userId: string, socketId: string): Promise<number | null> {
    if (this.client == null) {
      return null;
    }
    try {
      const result = await this.client.eval(
        `redis.call('SADD', KEYS[1], ARGV[1])
         redis.call('SADD', KEYS[2], ARGV[2])
         return redis.call('SCARD', KEYS[2])`,
        2,
        this.liveUserSocketsKey(livestreamId, userId),
        this.liveViewersKey(livestreamId),
        socketId,
        userId,
      );
      return Number(result);
    } catch (err) {
      this.logger.warn(`addPresence failed: ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * Atomically removes one socket. The user leaves the viewer SET only when
   * their last tab disconnects, preventing a reconnect/disconnect race from
   * deleting active presence.
   */
  async removePresence(
    livestreamId: string,
    userId: string,
    socketId: string,
  ): Promise<number | null> {
    if (this.client == null) {
      return null;
    }
    try {
      const result = await this.client.eval(
        `redis.call('SREM', KEYS[1], ARGV[1])
         local remaining = redis.call('SCARD', KEYS[1])
         if remaining == 0 then
           redis.call('DEL', KEYS[1])
           redis.call('SREM', KEYS[2], ARGV[2])
         end
         return redis.call('SCARD', KEYS[2])`,
        2,
        this.liveUserSocketsKey(livestreamId, userId),
        this.liveViewersKey(livestreamId),
        socketId,
        userId,
      );
      return Number(result);
    } catch (err) {
      this.logger.warn(`removePresence failed: ${(err as Error).message}`);
      return null;
    }
  }

  // ── presence (SADD / SREM / SCARD — never GET+SET) ──────────────────

  async addViewer(livestreamId: string, userId: string): Promise<number | null> {
    if (this.client == null) {
      return null;
    }
    try {
      await this.client.sadd(this.liveViewersKey(livestreamId), userId);
      return await this.client.scard(this.liveViewersKey(livestreamId));
    } catch (err) {
      this.logger.warn(`addViewer failed: ${(err as Error).message}`);
      return null;
    }
  }

  async removeViewer(livestreamId: string, userId: string): Promise<number | null> {
    if (this.client == null) {
      return null;
    }
    try {
      await this.client.srem(this.liveViewersKey(livestreamId), userId);
      return await this.client.scard(this.liveViewersKey(livestreamId));
    } catch (err) {
      this.logger.warn(`removeViewer failed: ${(err as Error).message}`);
      return null;
    }
  }

  async viewerCount(livestreamId: string): Promise<number | null> {
    if (this.client == null) {
      return null;
    }
    try {
      return await this.client.scard(this.liveViewersKey(livestreamId));
    } catch (err) {
      this.logger.warn(`viewerCount failed: ${(err as Error).message}`);
      return null;
    }
  }

  // ── room state cache (hash) ─────────────────────────────────────────

  async setRoomState(
    livestreamId: string,
    state: {
      status?: string;
      pinnedProductId?: string | null;
      pinnedProductIds?: string[] | null;
      likeCount?: number;
    },
  ): Promise<void> {
    if (this.client == null) {
      return;
    }
    try {
      const flat: Record<string, string> = {};
      if (state.status != null) {
        flat.status = state.status;
      }
      if (state.pinnedProductId !== undefined) {
        flat.pinnedProductId = state.pinnedProductId ?? '';
      }
      if (state.pinnedProductIds !== undefined) {
        // JSON array; empty list stored as '' so absence and "no pins" stay
        // distinguishable from a parse failure on read.
        flat.pinnedProductIds =
          state.pinnedProductIds != null && state.pinnedProductIds.length > 0
            ? JSON.stringify(state.pinnedProductIds)
            : '';
      }
      if (state.likeCount !== undefined) {
        flat.likeCount = String(state.likeCount);
      }
      if (Object.keys(flat).length > 0) {
        await this.client.hset(this.liveStateKey(livestreamId), flat);
      }
    } catch (err) {
      this.logger.warn(`setRoomState failed: ${(err as Error).message}`);
    }
  }

  async getRoomState(livestreamId: string): Promise<{
    status: string | null;
    pinnedProductId: string | null;
    pinnedProductIds: string[] | null;
    likeCount: number | null;
  }> {
    const empty = { status: null, pinnedProductId: null, pinnedProductIds: null, likeCount: null };
    if (this.client == null) {
      return empty;
    }
    try {
      const raw = await this.client.hgetall(this.liveStateKey(livestreamId));
      let pinnedProductIds: string[] | null = null;
      if (raw.pinnedProductIds != null && raw.pinnedProductIds !== '') {
        try {
          const parsed: unknown = JSON.parse(raw.pinnedProductIds);
          if (Array.isArray(parsed)) {
            pinnedProductIds = parsed.filter((v): v is string => typeof v === 'string');
          }
        } catch {
          // Corrupt cache value — fall back to the legacy single-pin field.
        }
      }
      const legacyPinned =
        raw.pinnedProductId != null && raw.pinnedProductId !== '' ? raw.pinnedProductId : null;
      return {
        status: raw.status ?? null,
        pinnedProductId: legacyPinned ?? pinnedProductIds?.[0] ?? null,
        pinnedProductIds,
        likeCount: raw.likeCount != null && raw.likeCount !== '' ? Number(raw.likeCount) : null,
      };
    } catch (err) {
      this.logger.warn(`getRoomState failed: ${(err as Error).message}`);
      return empty;
    }
  }

  // ── like-count cache (INCR/DECR, MySQL is source of truth) ──────────

  async incrLikeCount(livestreamId: string): Promise<number | null> {
    if (this.client == null) {
      return null;
    }
    try {
      return await this.client.incr(this.liveLikeCountKey(livestreamId));
    } catch (err) {
      this.logger.warn(`incrLikeCount failed: ${(err as Error).message}`);
      return null;
    }
  }

  async decrLikeCount(livestreamId: string): Promise<number | null> {
    if (this.client == null) {
      return null;
    }
    try {
      const value = await this.client.decr(this.liveLikeCountKey(livestreamId));
      if (value < 0) {
        await this.client.set(this.liveLikeCountKey(livestreamId), '0');
        return 0;
      }
      return value;
    } catch (err) {
      this.logger.warn(`decrLikeCount failed: ${(err as Error).message}`);
      return null;
    }
  }

  async setLikeCount(livestreamId: string, count: number): Promise<void> {
    if (this.client == null) {
      return;
    }
    try {
      await this.client.set(this.liveLikeCountKey(livestreamId), String(Math.max(0, count)));
    } catch (err) {
      this.logger.warn(`setLikeCount failed: ${(err as Error).message}`);
    }
  }

  /**
   * Rate-limit counter: INCR + EXPIRE window on first hit.
   * Returns the current count, or null when Redis is unavailable —
   * null means "unknown", and comment callers must REJECT (fail-closed).
   */
  async incrRateLimit(
    livestreamId: string,
    userId: string,
    windowSeconds: number,
  ): Promise<number | null> {
    if (this.client == null) {
      return null;
    }
    try {
      const key = this.liveRateLimitKey(livestreamId, userId);
      const count = await this.client.incr(key);
      if (count === 1) {
        await this.client.expire(key, windowSeconds);
      }
      return count;
    } catch (err) {
      this.logger.warn(`incrRateLimit failed: ${(err as Error).message}`);
      return null;
    }
  }

  // ── socket→room mapping (for disconnect cleanup) ────────────────────

  async trackConnection(socketId: string, userId: string, livestreamId: string): Promise<void> {
    if (this.client == null) {
      return;
    }
    try {
      await this.client.set(this.connKey(socketId), `${userId}:${livestreamId}`, 'EX', 300);
    } catch (err) {
      this.logger.warn(`trackConnection failed: ${(err as Error).message}`);
    }
  }

  async readConnection(socketId: string): Promise<{ userId: string; livestreamId: string } | null> {
    if (this.client == null) {
      return null;
    }
    try {
      const raw = await this.client.get(this.connKey(socketId));
      if (raw == null) {
        return null;
      }
      const idx = raw.indexOf(':');
      if (idx <= 0) {
        return null;
      }
      return { userId: raw.slice(0, idx), livestreamId: raw.slice(idx + 1) };
    } catch (err) {
      this.logger.warn(`readConnection failed: ${(err as Error).message}`);
      return null;
    }
  }

  async clearConnection(socketId: string): Promise<void> {
    if (this.client == null) {
      return;
    }
    try {
      await this.client.del(this.connKey(socketId));
    } catch (err) {
      this.logger.warn(`clearConnection failed: ${(err as Error).message}`);
    }
  }

  /** Apply TTL to all ephemeral keys of a stream (called on ENDED). */
  async expireStreamKeys(livestreamId: string, ttlSeconds: number): Promise<void> {
    if (this.client == null) {
      return;
    }
    try {
      await this.client.expire(this.liveViewersKey(livestreamId), ttlSeconds);
      await this.client.expire(this.liveStateKey(livestreamId), ttlSeconds);
      await this.client.expire(this.liveLikeCountKey(livestreamId), ttlSeconds);
      // Per-user socket SETs (Phase D3) are keyed by user, so they have to be
      // discovered by pattern. SCAN (not KEYS) keeps the server responsive.
      const pattern = `${keyPrefix()}live:${livestreamId}:user:*:sockets`;
      const found: string[] = [];
      let cursor = '0';
      do {
        const [next, keys] = await this.client.scan(
          cursor,
          'MATCH',
          pattern,
          'COUNT',
          100,
        );
        cursor = next;
        found.push(...keys);
      } while (cursor !== '0');
      for (const key of found) {
        await this.client.expire(key, ttlSeconds);
      }
    } catch (err) {
      this.logger.warn(`expireStreamKeys failed: ${(err as Error).message}`);
    }
  }

  // ── password reset OTP (fail closed — never degrade to success) ───────

  /** Logical key is pwd-reset:{email} under the shared application prefix. */
  passwordResetKey(email: string): string {
    return `${keyPrefix()}pwd-reset:${email.toLowerCase().trim()}`;
  }

  private passwordResetAttemptsKey(email: string): string {
    return `${this.passwordResetKey(email)}:attempts`;
  }

  private passwordResetRateLimitKey(email: string): string {
    return `${keyPrefix()}pwd-reset:${email.toLowerCase().trim()}:rate`;
  }

  /** Store a new OTP with TTL and clear the previous wrong-attempt counter. */
  async storePasswordResetOtp(
    email: string,
    otp: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    if (this.client == null) return false;
    try {
      const result = await this.client.eval(
        `redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
         redis.call('DEL', KEYS[2])
         return 1`,
        2,
        this.passwordResetKey(email),
        this.passwordResetAttemptsKey(email),
        otp,
        String(ttlSeconds),
      );
      return Number(result) === 1;
    } catch (err) {
      this.logger.warn(`storePasswordResetOtp failed: ${(err as Error).message}`);
      return false;
    }
  }

  /**
   * Atomically compare and delete the OTP. Wrong guesses are counted and the
   * OTP is burned after MAX_WRONG_ATTEMPTS. Returns 'unavailable' so auth code
   * can fail closed instead of treating a Redis outage as a bad OTP.
   */
  async consumePasswordResetOtp(
    email: string,
    candidate: string,
  ): Promise<'consumed' | 'invalid' | 'unavailable'> {
    if (this.client == null) return 'unavailable';
    try {
      const result = await this.client.eval(
        `local otp = redis.call('GET', KEYS[1])
         if not otp then return -1 end
         if otp == ARGV[1] then
           redis.call('DEL', KEYS[1])
           redis.call('DEL', KEYS[2])
           return 1
         end
         local attempts = redis.call('INCR', KEYS[2])
         if attempts == 1 then
           redis.call('EXPIRE', KEYS[2], ARGV[2])
         end
         if attempts >= tonumber(ARGV[3]) then
           redis.call('DEL', KEYS[1])
           redis.call('DEL', KEYS[2])
           return -2
         end
         return 0`,
        2,
        this.passwordResetKey(email),
        this.passwordResetAttemptsKey(email),
        candidate,
        String(PASSWORD_RESET_TTL_SECONDS),
        String(PASSWORD_RESET_MAX_WRONG_ATTEMPTS),
      );
      return Number(result) === 1 ? 'consumed' : 'invalid';
    } catch (err) {
      this.logger.warn(`consumePasswordResetOtp failed: ${(err as Error).message}`);
      return 'unavailable';
    }
  }

  /** Best-effort cleanup when mail delivery fails after the OTP was stored. */
  async deletePasswordResetOtp(email: string): Promise<boolean> {
    if (this.client == null) return false;
    try {
      await this.client.del(
        this.passwordResetKey(email),
        this.passwordResetAttemptsKey(email),
      );
      return true;
    } catch (err) {
      this.logger.warn(`deletePasswordResetOtp failed: ${(err as Error).message}`);
      return false;
    }
  }

  /** Request throttle; null means Redis is unavailable and callers must reject. */
  async incrPasswordResetRateLimit(
    email: string,
    windowSeconds: number,
  ): Promise<number | null> {
    if (this.client == null) return null;
    try {
      const key = this.passwordResetRateLimitKey(email);
      const count = await this.client.incr(key);
      if (count === 1) {
        await this.client.expire(key, windowSeconds);
      }
      return count;
    } catch (err) {
      this.logger.warn(`incrPasswordResetRateLimit failed: ${(err as Error).message}`);
      return null;
    }
  }
}
