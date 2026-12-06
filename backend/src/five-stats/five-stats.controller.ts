import { Controller, Get } from '@nestjs/common';
import { FiveStatsService } from './five-stats.service.js';

@Controller('five-stats')
export class FiveStatsController {
    constructor(private readonly fiveStats:FiveStatsService){}
     @Get()
        getLiveCount(){
            return this.fiveStats.getLiveCount();
        }
     @Get('scheduled')
     getScheduledCount()   {
        return this.fiveStats.getScheduledCount();
     }
}
