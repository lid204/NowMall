import { IsOptional, IsString } from 'class-validator';

export class CreateVnpayPaymentDto {
  @IsOptional()
  itemIds?: string[];

  @IsOptional()
  @IsString()
  promotionCode?: string;
}
