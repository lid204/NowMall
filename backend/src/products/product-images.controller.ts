import { Body, Controller, Delete, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateProductImageDto } from './dto/create-image.dto.js';
import { UpdateProductImageDto } from './dto/update-image.dto.js';
import { ProductsService } from './products.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('products')
export class ProductImagesController {
  constructor(private readonly productsService: ProductsService) {}

  @Post(':id/images')
  async addImage(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') productId: string,
    @Body() dto: CreateProductImageDto,
  ) {
    return this.productsService.addImage(user.userId, productId, dto);
  }

  @Patch(':id/images/:imageId')
  async updateImage(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') productId: string,
    @Param('imageId') imageId: string,
    @Body() dto: UpdateProductImageDto,
  ) {
    return this.productsService.updateImage(user.userId, productId, imageId, dto);
  }

  @Delete(':id/images/:imageId')
  async deleteImage(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') productId: string,
    @Param('imageId') imageId: string,
  ) {
    return this.productsService.deleteImage(user.userId, productId, imageId);
  }
}
