import { Type } from 'class-transformer';
import { IsISO8601, IsInt, IsOptional, Max, Min, ValidateIf } from 'class-validator';

export class ProductDiscountDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  discountPercent!: number;

  @IsOptional()
  @ValidateIf((_object, value) => value != null)
  @IsISO8601({ strict: true, strictSeparator: true })
  discountEndsAt?: string | null;
}
