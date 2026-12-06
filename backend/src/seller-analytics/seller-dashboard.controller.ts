import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { SellerDashboardService } from './seller-dashboard.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('seller/dashboard')
export class SellerDashboardController {
  constructor(private readonly dashboardService: SellerDashboardService) {}

  @Get('badges')
  badges(@CurrentUser() user: AuthUserPayload) {
    return this.dashboardService.getBadges(user.userId);
  }

  @Get()
  get(@CurrentUser() user: AuthUserPayload) {
    return this.dashboardService.get(user.userId);
  }
}
