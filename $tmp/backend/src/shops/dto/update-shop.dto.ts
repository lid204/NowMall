import { IsOptional, IsString, IsUrl, MaxLength, MinLength } from 'class-validator';

export class UpdateShopDto {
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
  @IsUrl()
  @MaxLength(500)
  logo?: string;

  /** Address buyers ship returned goods to (shown after a return is approved). */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  returnAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  returnPhone?: string;
}
