import { BadRequestException } from '@nestjs/common';
import { IsDateString, IsIn, IsOptional, IsString } from 'class-validator';

type Period = 'today' | '7d' | '30d' | 'custom';

export class AnalyticsQueryDto {
  @IsOptional()
  @IsString()
  @IsIn(['today', '7d', '30d', 'custom'])
  period?: Period;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  validate(): void {
    const p = this.period ?? '30d';
    if (p === 'custom') {
      if (!this.from || !this.to) {
        throw new BadRequestException('period=custom requires both from and to');
      }
      if (new Date(this.from) > new Date(this.to)) {
        throw new BadRequestException('from must be before to');
      }
    }
  }
}
