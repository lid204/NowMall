import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { OrdersService } from './orders.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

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
}
