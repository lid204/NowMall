import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CreateLivestreamReportDto } from './dto/index.js';
import { LivestreamReportsService } from './livestream-reports.service.js';

@UseGuards(JwtAuthGuard)
@Controller('livestreams/:livestreamId/reports')
export class LivestreamReportsController {
  constructor(private readonly reports: LivestreamReportsService) {}

  @Post()
  create(
    @CurrentUser() user: AuthUserPayload,
    @Param('livestreamId') livestreamId: string,
    @Body() dto: CreateLivestreamReportDto,
  ) {
    return this.reports.create(livestreamId, user.userId, dto);
  }
}
