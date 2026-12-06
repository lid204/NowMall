import { IsIn, IsOptional, IsString } from 'class-validator';

export type AdminReportsPeriod = '7d' | '30d' | 'all';

export class ReportsQueryDto {
  @IsOptional()
  @IsString()
  @IsIn(['7d', '30d', 'all'])
  period?: AdminReportsPeriod;
}
