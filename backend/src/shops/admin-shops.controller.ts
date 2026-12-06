import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AdminShopQueryDto } from './dto/admin-shop-query.dto.js';
import { UpdateShopStatusDto } from './dto/update-shop-status.dto.js';
import { ShopsService } from './shops.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/shops')
export class AdminShopsController {
  constructor(private readonly shopsService: ShopsService) {}

  @Get()
  async list(@Query() query: AdminShopQueryDto) {
    return this.shopsService.adminList(query);
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    return this.shopsService.adminFindById(id);
  }

  @Patch(':id/status')
  async updateStatus(@Param('id') id: string, @Body() dto: UpdateShopStatusDto) {
    return this.shopsService.adminUpdateStatus(id, dto.status);
  }
}
