import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AdminShopsController } from './admin-shops.controller.js';
import { ShopsPublicController } from './shops-public.controller.js';
import { ShopsSellerController } from './shops-seller.controller.js';
import { ShopsService } from './shops.service.js';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
  // Seller controller first so GET /shops/me wins over GET /shops/:id.
  controllers: [ShopsSellerController, ShopsPublicController, AdminShopsController],
  providers: [ShopsService],
  exports: [ShopsService],
})
export class ShopsModule {}
