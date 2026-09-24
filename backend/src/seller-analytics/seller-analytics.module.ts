import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { ShopsModule } from '../shops/shops.module.js';
import { SellerAnalyticsController } from './seller-analytics.controller.js';
import { SellerAnalyticsService } from './seller-analytics.service.js';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' }), ShopsModule],
  controllers: [SellerAnalyticsController],
  providers: [SellerAnalyticsService],
})
export class SellerAnalyticsModule {}
