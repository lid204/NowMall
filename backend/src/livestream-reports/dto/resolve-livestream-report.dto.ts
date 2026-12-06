import { IsIn, IsString } from 'class-validator';

export class ResolveLivestreamReportDto {
  @IsString()
  @IsIn(['FORCE_END', 'DISMISS'])
  action!: 'FORCE_END' | 'DISMISS';
}
