import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { ShopsModule } from '../shops/shops.module.js';
import { SellerDashboardController } from './seller-dashboard.controller.js';
import { SellerDashboardService } from './seller-dashboard.service.js';
import { SellerAnalyticsController } from './seller-analytics.controller.js';
import { SellerAnalyticsService } from './seller-analytics.service.js';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' }), ShopsModule],
  controllers: [SellerAnalyticsController, SellerDashboardController],
  providers: [SellerAnalyticsService, SellerDashboardService],
})
export class SellerAnalyticsModule {}
