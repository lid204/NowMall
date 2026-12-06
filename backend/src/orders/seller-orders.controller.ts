import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { ShopsService } from '../shops/shops.service.js';
import { UpdateOrderStatusDto, UpdateOrderTrackingDto } from './dto/order.dto.js';
import { OrdersService } from './orders.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('seller/orders')
export class SellerOrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly shopsService: ShopsService,
  ) {}

  private async requireShopId(userId: string): Promise<string> {
    const shop = await this.shopsService.requireShopByOwnerId(userId);
    return shop.id;
  }

  @Get()
  async list(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: Record<string, string | undefined>,
  ) {
    const shopId = await this.requireShopId(user.userId);
    return this.ordersService.listSellerOrders(user.userId, shopId, {
      status: query.status as never | undefined,
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
    });
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const shopId = await this.requireShopId(user.userId);
    return this.ordersService.getSellerOrder(user.userId, shopId, id);
  }

  /**
   * Thesis/demo repair for historical SUCCESS payments whose order-level
   * escrow hold was never credited. The service enforces PREPARING + SUCCESS
   * and performs the finance/wallet writes atomically and idempotently.
   */
  @Post(':id/dev-resync-escrow')
  async devResyncEscrow(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    const shopId = await this.requireShopId(user.userId);
    return this.ordersService.devResyncOrderEscrow(shopId, id);
  }

  @Patch(':id/status')
  async updateStatus(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    const shopId = await this.requireShopId(user.userId);
    return this.ordersService.updateSellerOrderStatus(user.userId, shopId, id, dto.status as never, {
      carrierName: dto.carrierName,
      trackingCode: dto.trackingCode,
      estimatedDelivery: dto.estimatedDelivery,
    });
  }

  /** Attach or correct carrier tracking for an order that is already SHIPPING. */
  @Patch(':id/tracking')
  async updateTracking(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateOrderTrackingDto,
  ) {
    const shopId = await this.requireShopId(user.userId);
    return this.ordersService.updateSellerOrderTracking(user.userId, shopId, id, dto);
  }
}
