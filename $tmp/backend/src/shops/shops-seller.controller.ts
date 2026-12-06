import { Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateShopDto } from './dto/create-shop.dto.js';
import { UpdateShopDto } from './dto/update-shop.dto.js';
import { ShopsService } from './shops.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('shops')
export class ShopsSellerController {
  constructor(private readonly shopsService: ShopsService) {}

  @Get('me')
  async getMyShop(@CurrentUser() user: AuthUserPayload) {
    return this.shopsService.requireShopByOwnerId(user.userId);
  }

  @Post()
  async create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateShopDto) {
    return this.shopsService.create(user.userId, dto);
  }

  @Patch('me')
  async updateMyShop(@CurrentUser() user: AuthUserPayload, @Body() dto: UpdateShopDto) {
    return this.shopsService.updateByOwner(user.userId, dto);
  }
}
