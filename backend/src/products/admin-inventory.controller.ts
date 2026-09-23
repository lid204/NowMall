import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { UpdateInventoryDto } from './dto/update-inventory.dto.js';
import { ProductsService } from './products.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/inventory')
export class AdminInventoryController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  async list() {
    return this.productsService.adminListInventory();
  }

  @Get(':productId')
  async getOne(@Param('productId') productId: string) {
    return this.productsService.adminGetInventory(productId);
  }

  @Patch(':productId')
  async update(
    @Param('productId') productId: string,
    @Body() dto: UpdateInventoryDto,
  ) {
    return this.productsService.adminUpdateInventory(productId, dto.quantity);
  }
}
