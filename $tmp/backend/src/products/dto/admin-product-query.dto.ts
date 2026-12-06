import { IsEnum, IsOptional } from 'class-validator';
import { ProductStatus } from '@prisma/client';
import { ProductQueryDto } from './product-query.dto.js';

export class AdminProductQueryDto extends ProductQueryDto {
  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;
}
