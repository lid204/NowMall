import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CategoriesService } from './categories.service.js';

@Controller('categories')
export class CategoriesPublicController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  async list() {
    return this.categoriesService.listPublic();
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    return this.categoriesService.findPublicById(id);
  }
  @Get()
  listCate(){
    return this.categoriesService.listCate()
  }
  @Post()
  createCate(@Body() body:any){
    return this.categoriesService.createCate(body)
  }
  deleteCate(@Param('id') id:string){
    return this.categoriesService.removeCata(id)
  }
}
