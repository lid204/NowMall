import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

/** live:join / live:leave */
export class LivestreamRoomDto {
  @IsString()
  @IsNotEmpty()
  livestreamId!: string;
}

/** live:comment */
export class SendCommentDto {
  @IsString()
  @IsNotEmpty()
  livestreamId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  content!: string;
}

/** live:reply */
export class SendReplyDto extends SendCommentDto {
  @IsString()
  @IsNotEmpty()
  parentId!: string;
}

/** live:like / live:unlike */
export class LikeDto {
  @IsString()
  @IsNotEmpty()
  livestreamId!: string;
}

/** live:pin-product */
export class PinProductDto {
  @IsString()
  @IsNotEmpty()
  livestreamId!: string;

  @IsString()
  @IsNotEmpty()
  productId!: string;
}
