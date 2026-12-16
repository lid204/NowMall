import { Body, Controller, Delete, Param, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { ProductDiscountDto } from './dto/product-discount.dto.js';
import { ProductDiscountsService } from './product-discounts.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('seller/products')
export class SellerProductDiscountsController {
  constructor(private readonly discounts: ProductDiscountsService) {}

  @Patch('discount/bulk')
  bulkUpdate(@CurrentUser() user: AuthUserPayload, @Body() dto: ProductDiscountDto) {
    return this.discounts.sellerBulkUpdate(user.userId, dto);
  }

  @Delete('discount/bulk')
  bulkClear(@CurrentUser() user: AuthUserPayload) {
    return this.discounts.sellerBulkClear(user.userId);
  }

  @Patch(':id/discount')
  update(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: ProductDiscountDto,
  ) {
    return this.discounts.sellerUpdate(user.userId, id, dto);
  }

  @Delete(':id/discount')
  clear(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.discounts.sellerClear(user.userId, id);
  }
}
