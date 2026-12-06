import { Controller, Get, Param } from '@nestjs/common';
import { ShopsService } from './shops.service.js';

@Controller('shops')
export class ShopsPublicController {
  constructor(private readonly shopsService: ShopsService) {}

  @Get()
  async list() {
    return this.shopsService.listPublic();
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    return this.shopsService.findPublicById(id);
  }
}
