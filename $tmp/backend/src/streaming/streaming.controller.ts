import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ShopsService } from '../shops/shops.service.js';
import { StreamingService } from './streaming.service.js';

/**
 * Phase 13 — streaming endpoints.
 *
 * Three surfaces, deliberately different:
 *   1. `POST /streaming/publish` — called by nginx-rtmp's `on_publish` with
 *      the raw stream name. UNAUTHENTICATED by design (nginx has no
 *      JWT-capable client); the stream key IS the credential. It verifies
 *      key + LIVE status, logs nothing secret, and returns 204/2xx so nginx
 *      accepts — or 401 so nginx rejects.
 *   2. `GET /streaming/ingest/:livestreamId` — owner-only OBS settings
 *      (stream key, RTMP URL, stream name). SELLER via shop ownership, ADMIN
 *      via SUPER scope. The key never appears anywhere else.
 *   3. `GET /streaming/status` — public capability flag: is publish auth
 *      actually wired up? The frontend uses this to label the player honestly
 *      instead of assuming "LIVE ⇒ video".
 */

@Controller('streaming')
export class StreamingController {
  constructor(
    private readonly streaming: StreamingService,
    private readonly prisma: PrismaService,
    private readonly shops: ShopsService,
  ) {}

  // ── 1. on_publish (streaming server only) ──────────────────────────

  // nginx-rtmp treats any 2xx as accept, any other code as reject.
  @Post('publish')
  @HttpCode(204)
  async publish(@Body() body: Record<string, unknown>): Promise<void> {
    // nginx-rtmp posts application/x-www-form-urlencoded: { ..., name, key, args }.
    // The stream key lives in the RTMP query string `?key=` — nginx splits it
    // to a dedicated `key` field and removes it from `name`, which stays the
    // livestream id. Check `key` first, then fall back to parsing `args`
    // (preserved for direct curl probes).
    const name = typeof body?.name === 'string' ? body.name : '';
    const key = typeof body?.key === 'string' ? body.key : '';
    const args = typeof body?.args === 'string' ? body.args : '';
    const effectiveArgs = key !== '' ? `key=${key}` : args;
    try {
      await this.streaming.authorizePublish(name, effectiveArgs);
    } catch (err) {
      // Re-throw as a plain 401 — never leak whether the id, the key, or the
      // status was wrong. A scanner learns nothing per attempt.
      void err;
      throw new UnauthorizedException('Publish rejected.');
    }
  }

  // ── 2. owner-only ingest settings ──────────────────────────────────

  @Get('ingest/:livestreamId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SELLER', 'ADMIN')
  async ingest(
    @CurrentUser() user: AuthUserPayload,
    @Param('livestreamId') livestreamId: string,
  ) {
    const stream = await this.prisma.livestream.findUnique({
      where: { id: livestreamId },
      select: { id: true, type: true, shopId: true },
    });
    if (stream == null) {
      throw new ForbiddenException('Livestream not found.');
    }
    if (stream.type === 'SUPER') {
      // SUPER streams belong to the platform — ADMIN only.
      if (user.role !== 'ADMIN' || stream.shopId != null) {
        throw new ForbiddenException('You cannot publish to this livestream.');
      }
    } else {
      // SHOP streams — the SELLER must own the shop. An ADMIN asking for a
      // SHOP key gets the same 403 as a stranger's SELLER.
      if (user.role !== 'SELLER') {
        throw new ForbiddenException('You cannot publish to this livestream.');
      }
      const shop = await this.shops.requireShopByOwnerId(user.userId);
      if (shop.id !== stream.shopId) {
        throw new ForbiddenException('You cannot publish to this livestream.');
      }
    }
    if (!this.streaming.isConfigured()) {
      throw new ForbiddenException('Streaming is not configured on this server.');
    }
    const settings = await this.streaming.ingestSettings(livestreamId);
    return { ...settings, configured: true };
  }

  // ── 3. public capability status ────────────────────────────────────

  @Get('status')
  async status() {
    const { hlsBase } = this.streaming.getPublicEndpoints();
    return {
      configured: this.streaming.isConfigured(),
      // publishAuth is true whenever keys can be derived — it says nothing
      // about whether THIS deployment wired on_publish into nginx.
      // The compose file is the source of truth for that; see the Phase 13
      // report for how to verify.
      publishAuth: this.streaming.isConfigured(),
      hlsBaseConfigured: hlsBase !== '',
    };
  }
}