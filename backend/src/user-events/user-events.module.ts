import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { UserEventsGateway } from './user-events.gateway.js';
import { UserEventsPublisher } from './user-events.publisher.js';

@Module({
  imports: [AuthModule],
  providers: [UserEventsGateway, UserEventsPublisher],
  exports: [UserEventsPublisher],
})
export class UserEventsModule {}
