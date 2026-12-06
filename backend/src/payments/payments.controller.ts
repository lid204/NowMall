import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateVnpayPaymentDto } from './dto/create-payment.dto.js';
import { PaymentsService } from './payments.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  /** Create a Payment (PENDING) + VNPAY sandbox redirect URL. */
  @Roles('USER')
  @Post('vnpay/create')
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateVnpayPaymentDto) {
    return this.paymentsService.createVnpayPayment(
      user.userId,
      dto.itemIds,
      dto.promotionCode,
      dto.addressId,
    );
  }

  @Roles('USER')
  @Get()
  list(@CurrentUser() user: AuthUserPayload) {
    return this.paymentsService.listMyPayments(user.userId);
  }

  @Roles('USER')
  @Get(':id')
  detail(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.paymentsService.getById(user.userId, id);
  }

  @Roles('USER')
  @Patch(':id/cancel')
  cancel(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.paymentsService.cancel(user.userId, id);
  }

  /**
   * Dev-only manual finalization for a PENDING payment whose VNPAY IPN never
   * arrived (common with local tunnels). ADMIN or the seller owning an order
   * on the payment; disabled outright when NODE_ENV=production.
   */
  @Post(':id/dev-finalize')
  devFinalize(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.paymentsService.devFinalizePayment(id, { userId: user.userId, role: user.role });
  }
}

/**
 * Public return/IPN handler — no JWT (VNPAY calls it, not the user).
 * Security comes from HMAC-SHA512 signature + amount + txnRef verification.
 */
@Controller('payments/vnpay')
export class VnpayReturnController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('return')
  handleReturn(@Query() query: Record<string, string | string[] | undefined>) {
    return this.paymentsService.handleVnpayReturn(query);
  }

  /**
   * Phase F5 — server-to-server IPN. Responds in the VNPAY RspCode envelope:
   * 00 Confirm Success · 01 Order not found · 02 Order already confirmed ·
   * 04 Invalid Amount · 97 Invalid Checksum · 99 Unknown error.
   */
  @Get('ipn')
  handleIpn(@Query() query: Record<string, string | string[] | undefined>) {
    return this.paymentsService.handleVnpayIpn(query);
  }
}
