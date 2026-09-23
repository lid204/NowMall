import { IsOptional } from 'class-validator';

export class CreateVnpayPaymentDto {
  @IsOptional()
  itemIds?: string[];
}
