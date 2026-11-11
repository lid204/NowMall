import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AdminForceRefundDto } from '../returns/dto/return.dto.js';
import { ReturnsService } from '../returns/returns.service.js';
import { OrdersService } from './orders.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly returnsService: ReturnsService,
  ) {}

  @Get()
  list(
    @CurrentUser() _user: AuthUserPayload,
    @Query() query: Record<string, string | undefined>,
  ) {
    void _user;
    return this.ordersService.listAdminOrders({
      status: query.status as never | undefined,
      shopId: query.shopId,
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
    });
  }

  @Get(':id')
  detail(@CurrentUser() _user: AuthUserPayload, @Param('id') id: string) {
    void _user;
    return this.ordersService.getAdminOrder(id);
  }

  /** Admin force refund for disputes: full refund funded from the seller's escrow hold. */
  @Post(':id/force-refund')
  forceRefund(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: AdminForceRefundDto,
  ) {
    return this.returnsService.adminForceRefund(id, dto.reason, user.userId);
  }
}
