import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { ShopsModule } from '../shops/shops.module.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { SellerOrdersController } from './seller-orders.controller.js';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' }), ShopsModule],
  controllers: [OrdersController, SellerOrdersController, AdminOrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
