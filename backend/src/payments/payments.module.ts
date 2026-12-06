import { forwardRef, Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { CartModule } from '../cart/cart.module.js';
import { CheckoutModule } from '../checkout/checkout.module.js';
import { MailModule } from '../mail/mail.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsController, VnpayReturnController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { VnpayService } from './vnpay.service.js';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    CartModule,
    CheckoutModule,
    forwardRef(() => OrdersModule),
    MailModule,
  ],
  controllers: [PaymentsController, VnpayReturnController],
  providers: [PaymentsService, VnpayService],
  exports: [PaymentsService, VnpayService],
})
export class PaymentsModule {}
