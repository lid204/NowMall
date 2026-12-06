import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateAddressDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  receiverName!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(20)
  phoneNumber!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  province!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  district!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  ward!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  streetAddress!: string;

  /** When true this address becomes the user's only default. */
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateAddressDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  receiverName?: string;

  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(20)
  phoneNumber?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  province?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  district?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  ward?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  streetAddress?: string;

  /** When true this address becomes the user's only default. */
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
