import { Controller, Get } from '@nestjs/common';
import { RedisService } from './redis.service.js';

/** Phase 9 — Redis health probe (kept separate from /health to avoid regressions). */
@Controller('health/redis')
export class RedisHealthController {
  constructor(private readonly redis: RedisService) {}

  @Get()
  async check() {
    const status = await this.redis.ping();
    return { service: 'nowmall-redis', status, timestamp: new Date().toISOString() };
  }
}
