import { Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { ShopsService } from '../shops/shops.service.js';
import { ReturnsService } from './returns.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('seller/returns')
export class SellerReturnsController {
  constructor(
    private readonly returnsService: ReturnsService,
    private readonly shopsService: ShopsService,
  ) {}

  private async requireShopId(userId: string): Promise<string> {
    const shop = await this.shopsService.requireShopByOwnerId(userId);
    return shop.id;
  }

  @Get()
  async list(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: { status?: string; page?: string; limit?: string },
  ) {
    const shopId = await this.requireShopId(user.userId);
    return this.returnsService.listShopReturns(shopId, {
      status: query.status,
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
    });
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const shopId = await this.requireShopId(user.userId);
    return this.returnsService.getShopReturn(shopId, id);
  }

  @Patch(':id/approve')
  async approve(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const shopId = await this.requireShopId(user.userId);
    return this.returnsService.approveReturn(shopId, id, user.userId);
  }

  @Patch(':id/reject')
  async reject(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const shopId = await this.requireShopId(user.userId);
    return this.returnsService.rejectReturn(shopId, id, user.userId);
  }

  @Patch(':id/cancel')
  async cancel(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const shopId = await this.requireShopId(user.userId);
    return this.returnsService.cancelShopReturn(shopId, id, user.userId);
  }

  @Patch(':id/received')
  async received(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const shopId = await this.requireShopId(user.userId);
    return this.returnsService.markReceived(shopId, id, user.userId);
  }

  /** Seller confirms the returned goods arrived → refund executes (→ REFUNDED). */
  @Patch(':id/confirm-received')
  async confirmReceived(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const shopId = await this.requireShopId(user.userId);
    return this.returnsService.confirmReceived(shopId, id, user.userId);
  }
}
