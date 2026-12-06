import { Module } from '@nestjs/common';
import { LivePracticeService } from './live-practice.service.js';
import { LivePracticeController } from './live-practice.controller.js';

@Module({
  providers: [LivePracticeService],
  controllers: [LivePracticeController]
})
export class LivePracticeModule {}
