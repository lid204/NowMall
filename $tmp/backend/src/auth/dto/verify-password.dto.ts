import { IsString, MaxLength, MinLength } from 'class-validator';

export class VerifyPasswordDto {
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password!: string;
}
