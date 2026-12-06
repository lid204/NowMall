import { DiscountBearer, PromotionScope, PromotionStatus } from '@prisma/client';
import { IsEnum, IsIn, IsInt, IsNumberString, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreatePromotionDto {
  @IsString()
  @MaxLength(50)
  code!: string;

  @IsString()
  @MaxLength(300)
  name!: string;

  @IsString()
  @IsIn(['AMOUNT', 'PERCENT'])
  discountType!: 'AMOUNT' | 'PERCENT';

  @IsNumberString()
  discountValue!: string;

  @IsOptional()
  @IsNumberString()
  maxDiscount?: string;

  @IsOptional()
  @IsNumberString()
  minOrderAmount?: string;

  @IsEnum(DiscountBearer)
  discountBearer!: DiscountBearer;

  @IsEnum(PromotionScope)
  scope!: PromotionScope;

  @IsOptional()
  @IsString()
  shopId?: string;

  @IsOptional()
  @IsEnum(PromotionStatus)
  status?: PromotionStatus;

  @IsOptional()
  @IsInt()
  @Min(1)
  usageLimit?: number;
}

export class UpdatePromotionStatusDto {
  @IsEnum(PromotionStatus)
  status!: PromotionStatus;
}
