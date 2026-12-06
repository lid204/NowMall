import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { WalletsModule } from '../wallets/wallets.module.js';
import { FinanceModule } from '../finance/finance.module.js';
import { ReturnsModule } from '../returns/returns.module.js';
import { ShippingModule } from '../shipping/shipping.module.js';
import { ShopsModule } from '../shops/shops.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UserEventsModule } from '../user-events/user-events.module.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { OrdersCompletionScheduler } from './orders-completion.scheduler.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { SellerOrdersController } from './seller-orders.controller.js';
import { OrderPracticeController } from './order-practice.controller.js';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    ShopsModule,
    FinanceModule,
    ShippingModule,
    WalletsModule,
    ReturnsModule,
    NotificationsModule,
    UserEventsModule,
  ],
  controllers: [OrdersController, SellerOrdersController, AdminOrdersController,OrderPracticeController],
  providers: [OrdersService, OrdersCompletionScheduler],
  exports: [OrdersService],
})
export class OrdersModule {}
