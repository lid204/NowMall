import { Module } from '@nestjs/common';
import { RedisHealthController } from './redis-health.controller.js';
import { RedisService } from './redis.service.js';

/**
 * Phase 9 — Redis ephemeral state.
 * Extracted as its own module so both LivestreamsModule (TTL/reconcile)
 * and RealtimeModule (presence/rate-limit) can share one client without
 * a circular import between them.
 */
@Module({
  controllers: [RedisHealthController],
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
