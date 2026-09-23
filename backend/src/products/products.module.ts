import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { ShopsModule } from '../shops/shops.module.js';
import { AdminInventoryController } from './admin-inventory.controller.js';
import { AdminProductsController } from './admin-products.controller.js';
import { InventoryController } from './inventory.controller.js';
import { ProductImagesController } from './product-images.controller.js';
import { ProductsPublicController } from './products-public.controller.js';
import { ProductsSellerController } from './products-seller.controller.js';
import { ProductsService } from './products.service.js';
import { ShopProductsPublicController } from './shop-products-public.controller.js';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' }), ShopsModule],
  // Seller controller first so GET /products/mine wins over GET /products/:id.
  controllers: [
    ProductsSellerController,
    ProductsPublicController,
    ShopProductsPublicController,
    ProductImagesController,
    InventoryController,
    AdminProductsController,
    AdminInventoryController,
  ],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
