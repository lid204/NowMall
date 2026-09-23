import { Controller, Get, Param, Query } from '@nestjs/common';
import { ProductQueryDto } from './dto/product-query.dto.js';
import { ProductsService } from './products.service.js';

@Controller('products')
export class ProductsPublicController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  async list(@Query() query: ProductQueryDto) {
    return this.productsService.listPublic(query);
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    return this.productsService.findPublicById(id);
  }
}
