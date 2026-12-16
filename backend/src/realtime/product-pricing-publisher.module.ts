import { Module } from '@nestjs/common';
import { ProductPricingPublisher } from './product-pricing-publisher.js';

@Module({
  providers: [ProductPricingPublisher],
  exports: [ProductPricingPublisher],
})
export class ProductPricingPublisherModule {}
