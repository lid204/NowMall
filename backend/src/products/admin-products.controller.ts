import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { ProductStatus } from '@prisma/client';
import { ProductQueryDto } from './dto/product-query.dto.js';
import { UpdateProductStatusDto } from './dto/update-product-status.dto.js';
import { ProductsService } from './products.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  async list(
    @Query() query: ProductQueryDto,
    @Query('status') status?: ProductStatus,
  ) {
    return this.productsService.adminList({ ...query, status });
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    return this.productsService.adminFindById(id);
  }

  @Patch(':id/status')
  async updateStatus(@Param('id') id: string, @Body() dto: UpdateProductStatusDto) {
    return this.productsService.adminUpdateStatus(id, dto.status);
  }
}
