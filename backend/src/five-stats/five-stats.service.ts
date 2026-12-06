import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class FiveStatsService {
    constructor(private readonly prisma:PrismaService){}
    async getLiveCount(){
        const count =await this.prisma.livestream.count({
            where:{status:'LIVE'},
        });
        return {count};
    }
    async getScheduledCount(){
        const count = await this.prisma.livestream.count({
            where:{status:'SCHEDULED'}
        })
        return {count}
    }
}
