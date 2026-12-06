import { Module } from '@nestjs/common';
import { LivestreamStatusPublisher } from './livestream-status.publisher.js';

@Module({
  providers: [LivestreamStatusPublisher],
  exports: [LivestreamStatusPublisher],
})
export class LivestreamStatusModule {}
