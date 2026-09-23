import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CartModule } from '../cart/cart.module.js';
import { CheckoutModule } from '../checkout/checkout.module.js';
import { PaymentsController, VnpayReturnController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { VnpayService } from './vnpay.service.js';

@Module({
  imports: [AuthModule, CartModule, CheckoutModule],
  controllers: [PaymentsController, VnpayReturnController],
  providers: [PaymentsService, VnpayService],
  exports: [PaymentsService, VnpayService],
})
export class PaymentsModule {}
