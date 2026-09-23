import { Injectable } from '@nestjs/common';

@Injectable()
export class HealthService {
  check() {
    return {
      status: 'ok',
      service: 'nowmall-backend',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  }
}
