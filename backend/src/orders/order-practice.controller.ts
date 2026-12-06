import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { OrdersService } from "./orders.service.js";

@Controller('orders-practice')
export class OrderPracticeController{
    constructor(private readonly orderService:OrdersService){}
    @Get()
    list(){
        return this.orderService.listPractice()
    }
    @Post()
    create(@Body()body:{productId:string;quanlity:number}){
        return this.orderService.createPractice(body.productId,Number(body.quanlity||1))
    }
    @Patch()
    updateStatus(@Param(':id')id:string,@Body()body:{status:any}){
        return this.orderService.updateStatusPractice(id,body.status)
    }
}