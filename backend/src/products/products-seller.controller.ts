import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { ProductQueryDto } from './dto/product-query.dto.js';
import { UpdateProductStatusDto } from './dto/update-product-status.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { ProductsService } from './products.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('products')
export class ProductsSellerController {
  constructor(private readonly productsService: ProductsService) {}

  @Get('mine')
  async listMine(@CurrentUser() user: AuthUserPayload, @Query() query: ProductQueryDto) {
    return this.productsService.listMine(user.userId, query);
  }

  @Get('mine/:id')
  async getMineById(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.productsService.getMineById(user.userId, id);
  }

  @Post()
  async create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateProductDto) {
    return this.productsService.create(user.userId, dto);
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(user.userId, id, dto);
  }

  @Patch(':id/status')
  async updateStatus(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateProductStatusDto,
  ) {
    return this.productsService.updateStatus(user.userId, id, dto.status);
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Query('hard') hard?: string,
  ) {
    return this.productsService.remove(user.userId, id, hard === 'true');
  }
}
