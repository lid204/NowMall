import { Body, Controller, Delete, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AdminProductQueryDto } from './dto/admin-product-query.dto.js';
import { ProductDiscountDto } from './dto/product-discount.dto.js';
import { ProductDiscountsService } from './product-discounts.service.js';
import { UpdateProductStatusDto } from './dto/update-product-status.dto.js';
import { ProductsService } from './products.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/products')
export class AdminProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly discounts: ProductDiscountsService,
  ) {}

  @Patch('discount/bulk')
  bulkDiscount(@Body() dto: ProductDiscountDto) {
    return this.discounts.adminBulkUpdate(dto);
  }

  @Delete('discount/bulk')
  clearBulkDiscount() {
    return this.discounts.adminBulkClear();
  }

  @Patch(':id/discount')
  updateDiscount(@Param('id') id: string, @Body() dto: ProductDiscountDto) {
    return this.discounts.adminUpdate(id, dto);
  }

  @Delete(':id/discount')
  clearDiscount(@Param('id') id: string) {
    return this.discounts.adminClear(id);
  }

  @Get()
  async list(@Query() query: AdminProductQueryDto) {
    return this.productsService.adminList(query);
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
