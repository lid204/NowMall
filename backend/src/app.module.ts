import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AdminDashboardModule } from './admin-dashboard/admin-dashboard.module.js';
import { AddressesModule } from './addresses/addresses.module.js';
import { AdminFinanceModule } from './admin-finance/admin-finance.module.js';
import { AdminReportsModule } from './admin-reports/admin-reports.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CartModule } from './cart/cart.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { CheckoutModule } from './checkout/checkout.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { HealthModule } from './health/health.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { SellerAnalyticsModule } from './seller-analytics/seller-analytics.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { LivestreamsModule } from './livestreams/livestreams.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProductsModule } from './products/products.module.js';
import { RedisModule } from './realtime/redis.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { RefundsModule } from './refunds/refunds.module.js';
import { ReturnsModule } from './returns/returns.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { ShippingModule } from './shipping/shipping.module.js';
import { ShopsModule } from './shops/shops.module.js';
import { StreamingModule } from './streaming/streaming.module.js';
import { UsersModule } from './users/users.module.js';
import { WalletsModule } from './wallets/wallets.module.js';
import { LivestreamReportsModule } from './livestream-reports/livestream-reports.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PromotionsModule } from './promotions/promotions.module.js';
import { FiveStatsModule } from './five-stats/five-stats.module.js';
import { LivePracticeModule } from './live-practice/live-practice.module.js';
import { RecentLivestreamModule } from './recent-livestream/recent-livestream.module.js';
import { UserEventsModule } from './user-events/user-events.module.js';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    AddressesModule,
    UsersModule,
    AuthModule,
    HealthModule,
    RedisModule,
    ShopsModule,
    CategoriesModule,
    ProductsModule,
    CartModule,
    CheckoutModule,
    PaymentsModule,
    OrdersModule,
    SellerAnalyticsModule,
    ShippingModule,
    FinanceModule,
    AdminFinanceModule,
    AdminReportsModule,
    AdminDashboardModule,
    ReviewsModule,
    ReturnsModule,
    RefundsModule,
    LivestreamsModule,
    LivestreamReportsModule,
    NotificationsModule,
    PromotionsModule,
    StreamingModule,
    RealtimeModule,
    WalletsModule,
    FiveStatsModule,
    LivePracticeModule,
    RecentLivestreamModule,
    UserEventsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
