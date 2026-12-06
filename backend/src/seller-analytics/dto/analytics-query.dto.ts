import { IsIn, IsOptional, IsString } from 'class-validator';

export type AnalyticsPeriod = '7d' | '30d' | 'all';

export class AnalyticsQueryDto {
  @IsOptional()
  @IsString()
  @IsIn(['7d', '30d', 'all'])
  period?: AnalyticsPeriod;
}
