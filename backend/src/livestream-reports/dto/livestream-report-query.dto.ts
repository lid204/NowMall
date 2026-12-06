import { IsIn, IsOptional, IsString } from 'class-validator';

export class LivestreamReportQueryDto {
  @IsOptional()
  @IsString()
  @IsIn(['PENDING', 'RESOLVED', 'DISMISSED'])
  status?: 'PENDING' | 'RESOLVED' | 'DISMISSED';
}
