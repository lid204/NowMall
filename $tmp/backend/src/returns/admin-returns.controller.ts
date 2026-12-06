import { Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { ReturnsService } from './returns.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/returns')
export class AdminReturnsController {
  constructor(private readonly returnsService: ReturnsService) {}

  @Get()
  list(
    @Query() query: { status?: string; shopId?: string; page?: string; limit?: string },
  ) {
    return this.returnsService.listAdminReturns({
      status: query.status,
      shopId: query.shopId,
      page: query.page != null ? Number(query.page) : undefined,
      limit: query.limit != null ? Number(query.limit) : undefined,
    });
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.returnsService.getAdminReturn(id);
  }

  @Patch(':id/complete')
  complete(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.returnsService.completeReturn(id, user.userId);
  }
}
