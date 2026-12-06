import { Module } from '@nestjs/common';
import { RecentLivestreamController } from './recent-livestream.controller.js';
import { RecentLivestreamService } from './recent-livestream.service.js';

@Module({
  controllers: [RecentLivestreamController],
  providers: [RecentLivestreamService]
})
export class RecentLivestreamModule {}
