import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { ShopsModule } from '../shops/shops.module.js';
import { ProductPricingPublisherModule } from '../realtime/product-pricing-publisher.module.js';
import { AdminInventoryController } from './admin-inventory.controller.js';
import { AdminProductsController } from './admin-products.controller.js';
import { InventoryController } from './inventory.controller.js';
import { ProductImagesController } from './product-images.controller.js';
import { ProductsPublicController } from './products-public.controller.js';
import { ProductsSellerController } from './products-seller.controller.js';
import { ProductsService } from './products.service.js';
import { ProductDiscountsService } from './product-discounts.service.js';
import { SellerProductDiscountsController } from './seller-product-discounts.controller.js';
import { ShopProductsPublicController } from './shop-products-public.controller.js';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    ShopsModule,
    ProductPricingPublisherModule,
  ],
  // Seller controller first so GET /products/mine wins over GET /products/:id.
  controllers: [
    ProductsSellerController,
    SellerProductDiscountsController,
    ProductsPublicController,
    ShopProductsPublicController,
    ProductImagesController,
    InventoryController,
    AdminProductsController,
    AdminInventoryController,
  ],
  providers: [ProductsService, ProductDiscountsService],
  exports: [ProductsService],
})
export class ProductsModule {}
