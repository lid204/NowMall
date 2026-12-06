import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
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
  @Post('practice')
  createPractice(@Body()body:any){
    return this.productsService.createPractice(body)
  }
  @Patch('practice/:id')
  updatePractice(@Param('id')id:string, @Body()body:any){
    return this.productsService.updatePractice(id,body)
  }
 @Delete('practice/:id')
  removePractice(@Param('id') id: string) {
    console.log('ID XOA:', id);
    return this.productsService.removePractice(id);
}
}
