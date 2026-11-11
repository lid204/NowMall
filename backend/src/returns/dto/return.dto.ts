import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ReturnItemDto {
  @IsString()
  orderItemId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

export class CreateReturnDto {
  @IsString()
  orderId!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReturnItemDto)
  items!: ReturnItemDto[];

  @IsString()
  @MaxLength(500)
  reason!: string;

  /** Optional proof-photo URLs (max 5) attached by the buyer. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUrl({}, { each: true })
  evidenceUrls?: string[];
}

export class UpdateReturnStatusDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/** Buyer hands the return parcel to a carrier (APPROVED → RETURNING). */
export class SubmitReturnShipmentDto {
  @IsString()
  @MaxLength(100)
  carrierName!: string;

  @IsString()
  @MaxLength(100)
  trackingCode!: string;
}

/** Admin force refund for disputes — reason is mandatory for the audit trail. */
export class AdminForceRefundDto {
  @IsString()
  @MaxLength(500)
  reason!: string;
}
