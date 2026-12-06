import { IsDateString, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateLivestreamDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  /** ISO date string — optional; stream starts as SCHEDULED either way. */
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;
}
