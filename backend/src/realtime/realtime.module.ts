import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AuthModule } from '../auth/auth.module.js';
import { LivestreamsModule } from '../livestreams/livestreams.module.js';
import { ShopsModule } from '../shops/shops.module.js';
import { LivestreamGateway } from './livestream.gateway.js';
import { LivestreamStatusModule } from './livestream-status.module.js';
import { ProductPricingPublisherModule } from './product-pricing-publisher.module.js';
import { RealtimeService } from './realtime.service.js';
import { RedisModule } from './redis.module.js';
import { WsExceptionFilter } from './ws-exception.filter.js';
import { WsJwtGuard } from './ws-jwt.guard.js';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    AuthModule,
    RedisModule,
    LivestreamsModule,
    ShopsModule,
    LivestreamStatusModule,
    ProductPricingPublisherModule,
  ],
  providers: [RealtimeService, LivestreamGateway, WsJwtGuard, WsExceptionFilter],
  exports: [RealtimeService],
})
export class RealtimeModule {}
