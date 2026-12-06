import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class RecentLivestreamService {
    constructor(private readonly prisma:PrismaService){}
    list(){
        return this.prisma.livestream.findMany({
            where:{status:'ENDED'},
            orderBy:{endedAt:'desc'},
            take:2,
            select:{id:true,title:true,endedAt:true}
        })
    }
}
