import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AdminRefundsController } from './admin-refunds.controller.js';
import { RefundsService } from './refunds.service.js';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
  controllers: [AdminRefundsController],
  providers: [RefundsService],
  exports: [RefundsService],
})
export class RefundsModule {}
