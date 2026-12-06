import { Controller, Get } from '@nestjs/common';
import { RecentLivestreamService } from './recent-livestream.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('recent-livestream')
export class RecentLivestreamController {
    
    constructor(private readonly recentLivestream:RecentLivestreamService){}
    @Get('list')
    list(){
        return this.recentLivestream.list();
    }
}
