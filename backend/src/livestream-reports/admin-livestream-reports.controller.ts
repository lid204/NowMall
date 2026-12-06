import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { LivestreamReportQueryDto, ResolveLivestreamReportDto } from './dto/index.js';
import { LivestreamReportsService } from './livestream-reports.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/livestream-reports')
export class AdminLivestreamReportsController {
  constructor(private readonly reports: LivestreamReportsService) {}

  @Get()
  list(@Query() query: LivestreamReportQueryDto) {
    return this.reports.list(query.status);
  }

  @Patch(':id/resolve')
  resolve(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: ResolveLivestreamReportDto,
  ) {
    return this.reports.resolve(id, user.userId, dto.action);
  }
}
