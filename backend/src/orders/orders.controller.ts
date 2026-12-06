import { Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { OrdersService } from './orders.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('USER')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  list(@CurrentUser() user: AuthUserPayload, @Query() query: Record<string, string | undefined>) {
    return this.ordersService.listMyOrders(user.userId, {
      status: query.status as never | undefined,
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
    });
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.ordersService.getMyOrder(user.userId, id);
  }

  @Patch(':id/complete')
  complete(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.ordersService.completeMyOrder(user.userId, id);
  }

  @Patch(':id/cancel')
  cancel(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.ordersService.cancelMyOrder(user.userId, id);
  }
}
