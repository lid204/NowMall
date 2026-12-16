import { IsString, MaxLength, MinLength } from 'class-validator';

/** JWT-protected password change. Passwords are never trimmed. */
export class ChangePasswordDto {
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(100)
  newPassword!: string;
}
