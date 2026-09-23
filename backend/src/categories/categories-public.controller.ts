import { Controller, Get, Param } from '@nestjs/common';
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
}
