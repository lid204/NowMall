import { Module } from '@nestjs/common';
import { FiveStatsController } from './five-stats.controller.js';
import { FiveStatsService } from './five-stats.service.js';

@Module({
  controllers: [FiveStatsController],
  providers: [FiveStatsService]
})
export class FiveStatsModule {}
