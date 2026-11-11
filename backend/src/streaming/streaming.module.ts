import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ShopsModule } from '../shops/shops.module.js';
import { StreamingController } from './streaming.controller.js';
import { StreamingService } from './streaming.service.js';

/**
 * Phase 13 — streaming (RTMP→HLS) authorisation + owner ingest settings.
 * No new tables, no migration: stream keys are HMAC-derived, never stored.
 */
@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' }), PrismaModule, ShopsModule],
  controllers: [StreamingController],
  providers: [StreamingService],
  exports: [StreamingService],
})
export class StreamingModule {}
