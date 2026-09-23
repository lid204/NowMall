import { Controller, Get, Param, Query } from '@nestjs/common';
import { ProductQueryDto } from '../products/dto/product-query.dto.js';
import { ProductsService } from '../products/products.service.js';

@Controller('shops')
export class ShopProductsPublicController {
  constructor(private readonly productsService: ProductsService) {}

  @Get(':id/products')
  async listProducts(@Param('id') id: string, @Query() query: ProductQueryDto) {
    return this.productsService.listByShopPublic(id, query);
  }
}
