import { Body, Controller, ForbiddenException, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { ShopsService } from '../shops/shops.service.js';
import { CreateLivestreamDto } from './dto/create-livestream.dto.js';
import { LivestreamsService } from './livestreams.service.js';

/**
 * Phase 9 — SHOP livestream management (SELLER).
 * Ownership always via ShopsService.requireShopByOwnerId — no custom queries.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('seller/shops/:shopId/livestreams')
export class SellerLivestreamsController {
  constructor(
    private readonly livestreams: LivestreamsService,
    private readonly shops: ShopsService,
  ) {}

  private async requireOwnedStream(ownerUserId: string, shopId: string, livestreamId: string) {
    const shop = await this.shops.requireShopByOwnerId(ownerUserId);
    if (shop.id !== shopId) {
      throw new ForbiddenException('Livestream does not belong to your shop.');
    }
    const stream = await this.livestreams.requireLivestream(livestreamId);
    if (stream.shopId !== shop.id || stream.type !== 'SHOP') {
      throw new ForbiddenException('Livestream does not belong to your shop.');
    }
    return stream;
  }

  @Post()
  async create(
    @CurrentUser() user: AuthUserPayload,
    @Param('shopId') shopId: string,
    @Body() dto: CreateLivestreamDto,
  ) {
    const shop = await this.shops.requireShopByOwnerId(user.userId);
    if (shop.id !== shopId) {
      throw new ForbiddenException('Shop does not belong to you.');
    }
    return this.livestreams.createShopLivestream(shop.id, user.userId, dto);
  }

  @Post(':livestreamId/products/:productId')
  async attachProduct(
    @CurrentUser() user: AuthUserPayload,
    @Param('shopId') shopId: string,
    @Param('livestreamId') livestreamId: string,
    @Param('productId') productId: string,
  ) {
    await this.requireOwnedStream(user.userId, shopId, livestreamId);
    return this.livestreams.attachProduct(livestreamId, productId);
  }

  @Patch(':livestreamId/start')
  async start(
    @CurrentUser() user: AuthUserPayload,
    @Param('shopId') shopId: string,
    @Param('livestreamId') livestreamId: string,
  ) {
    await this.requireOwnedStream(user.userId, shopId, livestreamId);
    return this.livestreams.startLivestream(livestreamId, user.userId);
  }

  @Patch(':livestreamId/end')
  async end(
    @CurrentUser() user: AuthUserPayload,
    @Param('shopId') shopId: string,
    @Param('livestreamId') livestreamId: string,
  ) {
    await this.requireOwnedStream(user.userId, shopId, livestreamId);
    return this.livestreams.endLivestream(livestreamId, user.userId);
  }
}
