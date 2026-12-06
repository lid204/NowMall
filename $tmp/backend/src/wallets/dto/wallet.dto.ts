import { Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateWithdrawalDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @IsString()
  @MaxLength(100)
  bankName!: string;

  @IsString()
  @MaxLength(50)
  accountNumber!: string;

  @IsString()
  @MaxLength(100)
  accountName!: string;
}

export class ReviewWithdrawalDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  adminNote?: string;
}

export class WithdrawalQueryDto {
  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED', 'COMPLETED'])
  status?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED';

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 0 })
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 0 })
  @Min(1)
  limit?: number;
}
