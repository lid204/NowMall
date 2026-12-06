import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { UpdateInventoryDto } from './dto/update-inventory.dto.js';
import { ProductsService } from './products.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('products')
export class InventoryController {
  constructor(private readonly productsService: ProductsService) {}

  @Get(':id/inventory')
  async getInventory(@CurrentUser() user: AuthUserPayload, @Param('id') productId: string) {
    return this.productsService.getInventory(user.userId, productId);
  }

  @Patch(':id/inventory')
  async updateInventory(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') productId: string,
    @Body() dto: UpdateInventoryDto,
  ) {
    return this.productsService.updateInventory(user.userId, productId, dto.quantity);
  }
}
