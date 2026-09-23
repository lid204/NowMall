import { IsNumberString, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsNumberString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'price must be numeric with at most 2 decimals' })
  price?: string;

  @IsOptional()
  @IsString()
  categoryId?: string;
}
