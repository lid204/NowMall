import { Injectable } from '@nestjs/common';

@Injectable()
export class LivePracticeService {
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
}
