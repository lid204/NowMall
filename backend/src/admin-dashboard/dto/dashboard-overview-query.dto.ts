import { IsIn, IsOptional, IsString } from 'class-validator';

export type DashboardOverviewPeriod = '7d' | '30d';

export class DashboardOverviewQueryDto {
  @IsOptional()
  @IsString()
  @IsIn(['7d', '30d'])
  period?: DashboardOverviewPeriod;
}
