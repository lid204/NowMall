import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RedisModule } from '../realtime/redis.module.js';
import { LivestreamStatusModule } from '../realtime/livestream-status.module.js';
import { ShopsModule } from '../shops/shops.module.js';
import { UserEventsModule } from '../user-events/user-events.module.js';
import { AdminLivestreamsController } from './admin-livestreams.controller.js';
import { LivestreamsController } from './livestreams.controller.js';
import { LivestreamsService } from './livestreams.service.js';
import { SellerLivestreamsController } from './seller-livestreams.controller.js';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    RedisModule,
    LivestreamStatusModule,
    ShopsModule,
    NotificationsModule,
    UserEventsModule,
  ],
  controllers: [LivestreamsController, SellerLivestreamsController, AdminLivestreamsController],
  providers: [LivestreamsService],
  exports: [LivestreamsService],
})
export class LivestreamsModule {}
