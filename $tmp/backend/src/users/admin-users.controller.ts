import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminUserQueryDto, UpdateUserRoleDto, UpdateUserStatusDto } from './dto/index.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  list(@Query() query: AdminUserQueryDto) {
    return this.users.list(query);
  }

  @Patch(':id/role')
  updateRole(
    @CurrentUser() actor: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateUserRoleDto,
  ) {
    return this.users.updateRole(actor.userId, id, dto.role);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() actor: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.users.updateStatus(actor.userId, id, dto.isActive);
  }
}
