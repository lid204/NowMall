import { IsIn } from 'class-validator';

export type AdminUserRole = 'BUYER' | 'SELLER' | 'ADMIN';

export class UpdateUserRoleDto {
  @IsIn(['BUYER', 'SELLER', 'ADMIN'])
  role!: AdminUserRole;
}
