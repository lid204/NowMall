import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

/** New order status from the client — must be one of the valid OrderStatus values. */
export class UpdateOrderStatusDto {
  @IsString()
  @IsIn(['PREPARING', 'PACKED', 'SHIPPING', 'ARRIVED', 'DELIVERED', 'CANCELLED'])
  status!: 'PREPARING' | 'PACKED' | 'SHIPPING' | 'ARRIVED' | 'DELIVERED' | 'CANCELLED';
}

/** Optional cancellation reason supplied by the cancelling user/seller. */
export class CancelOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
