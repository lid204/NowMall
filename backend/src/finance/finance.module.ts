import { Module } from '@nestjs/common';
import { FeeService } from './fee.service.js';
import { FinanceService } from './finance.service.js';

@Module({
  providers: [FinanceService, FeeService],
  exports: [FinanceService, FeeService],
})
export class FinanceModule {}
