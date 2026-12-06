import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AdminDashboardService } from './admin-dashboard.service.js';
import { DashboardOverviewQueryDto } from './dto/dashboard-overview-query.dto.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dash: AdminDashboardService) {}

  @Get('badges')
  badges() {
    return this.dash.getBadges();
  }

  @Get('overview')
  overview(@Query() query: DashboardOverviewQueryDto) {
    return this.dash.getOverview(query.period);
  }

  @Get('stats')
  stats() {
    return this.dash.getStats();
  }
}
