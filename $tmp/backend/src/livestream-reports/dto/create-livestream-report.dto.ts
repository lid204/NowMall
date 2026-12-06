import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const LIVESTREAM_REPORT_REASONS = [
  'ADULT_OFFENSIVE',
  'HATE_EXTREMISM',
  'SCAM_PROHIBITED',
  'OTHER',
] as const;

export type LivestreamReportReason = (typeof LIVESTREAM_REPORT_REASONS)[number];

export class CreateLivestreamReportDto {
  @IsString()
  @IsIn(LIVESTREAM_REPORT_REASONS)
  reason!: LivestreamReportReason;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;
}
