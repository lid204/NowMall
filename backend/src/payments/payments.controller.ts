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
import type { Request } from 'express';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CreateVnpayPaymentDto } from './dto/create-payment.dto.js';
import { PaymentsService } from './payments.service.js';

@UseGuards(JwtAuthGuard)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  /** Create a Payment (PENDING) + VNPAY sandbox redirect URL. */
  @Post('vnpay/create')
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateVnpayPaymentDto, req: Request) {
    void req; // ip is normalized server-side in VnpayService for sandbox dev
    return this.paymentsService.createVnpayPayment(user.userId, dto.itemIds);
  }

  @Get()
  list(@CurrentUser() user: AuthUserPayload) {
    return this.paymentsService.listMyPayments(user.userId);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.paymentsService.getById(user.userId, id);
  }

  @Patch(':id/cancel')
  cancel(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.paymentsService.cancel(user.userId, id);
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

  @Get('ipn')
  handleIpn(@Query() query: Record<string, string | string[] | undefined>) {
    return this.paymentsService.handleVnpayReturn(query);
  }
}
