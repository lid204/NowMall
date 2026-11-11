import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateLivestreamDto } from './dto/create-livestream.dto.js';
import { LivestreamsService } from './livestreams.service.js';

/**
 * Phase 11 — Super Live management (ADMIN).
 *
 * Role comes from the verified JWT (RolesGuard), never from the request body.
 * Scope guard: these endpoints operate on platform-wide streams only
 * (type === 'SUPER', shopId === null). A SHOP livestream stays under SELLER
 * control via SellerLivestreamsController — admin endpoints must not be a
 * back door onto a shop's stream.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/livestreams')
export class AdminLivestreamsController {
  constructor(private readonly livestreams: LivestreamsService) {}

  private async requireSuperLivestream(livestreamId: string) {
    const stream = await this.livestreams.requireLivestream(livestreamId);
    if (stream.type !== 'SUPER' || stream.shopId != null) {
      throw new ForbiddenException('Only Super Live can be managed from the admin area.');
    }
    return stream;
  }

  @Post('super')
  createSuper(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateLivestreamDto) {
    return this.livestreams.createSuperLivestream(user.userId, dto);
  }

  /**
   * Admin view over SHOP livestreams (read-only except force-end).
   * The admin tabs in the Super Live page use this; moderation of comments /
   * pins on a seller stream still goes through the realtime ownership gate.
   */
  @Get()
  listSellerLives(
    @Query('status') status?: string,
    @Query('shopId') shopId?: string,
  ) {
    return this.livestreams.listLivestreams({ status, type: 'SHOP', shopId });
  }

  /**
   * Emergency stop for a seller stream stuck LIVE. SHOP-only on purpose:
   * SUPER streams use PATCH :id/end above so the scope distinction stays
   * visible in the route table.
   */
  @Patch(':id/force-end')
  async forceEnd(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const stream = await this.livestreams.requireLivestream(id);
    if (stream.type !== 'SHOP') {
      throw new ForbiddenException('Only seller livestreams can be force-ended here.');
    }
    return this.livestreams.endLivestream(id, user.userId);
  }

  /** Attach a system-wide product to a Super Live (idempotent, like Phase 10 seller attach). */
  @Post(':livestreamId/products/:productId')
  async attachProduct(
    @Param('livestreamId') livestreamId: string,
    @Param('productId') productId: string,
  ) {
    await this.requireSuperLivestream(livestreamId);
    return this.livestreams.attachProduct(livestreamId, productId);
  }

  @Patch(':id/start')
  async start(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    await this.requireSuperLivestream(id);
    return this.livestreams.startLivestream(id, user.userId);
  }

  @Patch(':id/end')
  async end(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    await this.requireSuperLivestream(id);
    return this.livestreams.endLivestream(id, user.userId);
  }
}
