import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { PrepareCheckoutDto } from '../cart/dto/cart.dto.js';
import { CheckoutService } from './checkout.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('USER')
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @Post('prepare')
  prepare(@CurrentUser() user: AuthUserPayload, @Body() dto: PrepareCheckoutDto) {
    return this.checkoutService.prepare(
      user.userId,
      dto.itemIds,
      dto.promotionCode,
      dto.addressId,
    );
  }
}
