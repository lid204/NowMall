import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  CreateWithdrawalDto,
  ReviewWithdrawalDto,
  WithdrawalQueryDto,
} from './dto/wallet.dto.js';
import { WalletsService } from './wallets.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
@Controller('seller/wallet')
export class SellerWalletController {
  constructor(private readonly wallets: WalletsService) {}

  @Get()
  get(@CurrentUser() user: AuthUserPayload) {
    return this.wallets.getSellerWallet(user.userId);
  }

  @Post('withdrawals')
  createWithdrawal(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CreateWithdrawalDto,
  ) {
    return this.wallets.createWithdrawal(user.userId, dto);
  }

  @Get('withdrawals')
  listWithdrawals(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: WithdrawalQueryDto,
  ) {
    return this.wallets.listSellerWithdrawals(user.userId, query);
  }
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/withdrawals')
export class AdminWithdrawalsController {
  constructor(private readonly wallets: WalletsService) {}

  @Get()
  list(@Query() query: WithdrawalQueryDto) {
    return this.wallets.listAdminWithdrawals(query);
  }

  @Patch(':id/approve')
  approve(@Param('id') id: string, @Body() dto: ReviewWithdrawalDto) {
    return this.wallets.approveWithdrawal(id, dto);
  }

  @Patch(':id/reject')
  reject(@Param('id') id: string, @Body() dto: ReviewWithdrawalDto) {
    return this.wallets.rejectWithdrawal(id, dto);
  }

  @Patch(':id/complete')
  complete(@Param('id') id: string, @Body() dto: ReviewWithdrawalDto) {
    return this.wallets.completeWithdrawal(id, dto);
  }
}
