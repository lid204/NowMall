import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

export function toOptionalBoolean({ value }: { value: unknown }): unknown {
  if (value === undefined) return undefined;
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return value;
}

export class DiscountedOnlyQueryDto {
  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  discountedOnly?: boolean;
}
