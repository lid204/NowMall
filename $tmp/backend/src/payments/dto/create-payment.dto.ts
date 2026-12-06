import { IsArray, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateVnpayPaymentDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  itemIds?: string[];

  @IsOptional()
  @IsString()
  promotionCode?: string;

  /** Delivery address owned by the authenticated user. Defaults to their default address. */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  addressId?: string;
}
