import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AnalyticsQueryDto } from './dto/analytics-query.dto.js';
import { SellerAnalyticsService } from './seller-analytics.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('seller/analytics')
export class SellerAnalyticsController {
  constructor(private readonly analyticsService: SellerAnalyticsService) {}

  @Get()
  get(@CurrentUser() user: AuthUserPayload, @Query() query: AnalyticsQueryDto) {
    query.validate();
    return this.analyticsService.get(user.userId, {
      period: query.period,
      from: query.from,
      to: query.to,
    });
  }
}
