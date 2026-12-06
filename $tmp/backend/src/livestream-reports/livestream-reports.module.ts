import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { LivestreamsModule } from '../livestreams/livestreams.module.js';
import { AdminLivestreamReportsController } from './admin-livestream-reports.controller.js';
import { LivestreamReportsController } from './livestream-reports.controller.js';
import { LivestreamReportsService } from './livestream-reports.service.js';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' }), LivestreamsModule],
  controllers: [LivestreamReportsController, AdminLivestreamReportsController],
  providers: [LivestreamReportsService],
})
export class LivestreamReportsModule {}
