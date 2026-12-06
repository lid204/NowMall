import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class LivePracticeService {
  constructor(private readonly prisma: PrismaService) {}

    check(){
        return{message:'Khac Nhu'}
    }
    ready(){
        return {"ready":true};  
    }
    hello(name:string){
        return{message:`Xin chao ${name}`};
    }
    room(id:string){
        return {message:`livestreamId: ${id}`}
    }
    shop(shopId:string){
       return { shopId: shopId };
    }
    findAllPractice(){
    return this.prisma.livestream.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
  }
  async createPractice(dto:any){
    const user = await this.prisma.user.findFirst();
    const shop = await this.prisma.shop.findFirst();
    return this.prisma.livestream.create({
      data:{
        title:dto.title,
        shopId:shop?.id,
        createdById:user!.id,
      }
    });
  }
  updatePractice(id:string,status:any){
    return this.prisma.livestream.update({
      where:{id},
      data:{status}
    });
  }
}
