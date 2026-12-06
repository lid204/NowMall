import { CategoryStatus } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateCategoryStatusDto {
  @IsEnum(CategoryStatus)
  status!: CategoryStatus;
}
