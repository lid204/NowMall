import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { ShopsModule } from '../shops/shops.module.js';
import { AdminWithdrawalsController, SellerWalletController } from './wallets.controller.js';
import { WalletsService } from './wallets.service.js';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' }), ShopsModule],
  controllers: [SellerWalletController, AdminWithdrawalsController],
  providers: [WalletsService],
  exports: [WalletsService],
})
export class WalletsModule {}
