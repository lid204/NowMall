import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { LivePracticeService } from './live-practice.service.js';

@Controller('live-practice')
export class LivePracticeController {
    constructor(private readonly livePractice:LivePracticeService){}
    @Get('check')
    check(){
        return this.livePractice.check();
    }@Get('test')
    test(){
        return this.livePractice.check();
    }@Get('ready')
    ready(){
        return this.livePractice.ready();
    }
    @Get('hello')
    hello(@Query('name')name='ban'){
        return this.livePractice.hello(name)
    }
    @Get('room')
    room(@Query('id')livestreamId:string='chua-chon'){
        return this.livePractice.room(livestreamId)
    }
    @Get('shop')
    shop(@Query('shopId')shopId:string='chưa chọn mã shop'){
        return this.livePractice.shop(shopId)
    }
    @Get()
  findAll(){
    return this.livePractice.findAllPractice();
  }
  @Post()
  create(@Body() body: any){
    return this.livePractice.createPractice(body);
  }
  @Patch(':id')
  update(@Param('id') id: string, @Body() body: any){
    return this.livePractice.updatePractice(id, body.status);
  }
}
