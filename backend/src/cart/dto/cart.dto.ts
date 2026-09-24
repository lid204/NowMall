import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class AddCartItemDto {
  @IsString()
  productId!: string;

  @IsInt()
  @Min(1)
  @Max(9999)
  quantity!: number;
}

export class UpdateCartItemDto {
  @IsInt()
  @Min(1)
  @Max(9999)
  quantity!: number;
}

export class PrepareCheckoutDto {
  @IsOptional()
  itemIds?: string[];

  @IsOptional()
  @IsString()
  promotionCode?: string;
}
