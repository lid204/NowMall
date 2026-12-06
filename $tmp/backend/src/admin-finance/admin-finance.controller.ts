import { Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AdminFinanceService } from './admin-finance.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/finance')
export class AdminFinanceController {
  constructor(private readonly finance: AdminFinanceService) {}

  @Get('overview')
  overview(
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.finance.overview({ period: query.period, from: query.from, to: query.to });
  }

  @Get('transactions')
  transactions(@Query() query: Record<string, string | undefined>) {
    return this.finance.listTransactions({
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
      type: query.type,
    });
  }

  @Get('fees')
  fees(@Query() query: Record<string, string | undefined>) {
    return this.finance.listFees({
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
    });
  }

  @Get('settlements')
  settlements(@Query() query: Record<string, string | undefined>) {
    return this.finance.listSettlements({
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
      status: query.status,
    });
  }

  @Patch('settlements/:id/settle')
  settle(@Param('id') id: string) {
    return this.finance.settleSettlement(id);
  }

  @Get('orders/:id')
  orderFinance(@Param('id') id: string) {
    return this.finance.getOrderFinance(id);
  }
}
