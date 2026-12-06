import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { ShopsModule } from '../shops/shops.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UserEventsModule } from '../user-events/user-events.module.js';
import { WalletsModule } from '../wallets/wallets.module.js';
import { AdminReturnsController } from './admin-returns.controller.js';
import { ReturnsController } from './returns.controller.js';
import { ReturnsService } from './returns.service.js';
import { SellerReturnsController } from './seller-returns.controller.js';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    ShopsModule,
    WalletsModule,
    NotificationsModule,
    UserEventsModule,
  ],
  controllers: [ReturnsController, SellerReturnsController, AdminReturnsController],
  providers: [ReturnsService],
  exports: [ReturnsService],
})
export class ReturnsModule {}
