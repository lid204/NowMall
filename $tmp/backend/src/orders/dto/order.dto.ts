import { IsIn, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';

/** New order status from the client — must be one of the valid OrderStatus values. */
export class UpdateOrderStatusDto {
  @IsString()
  @IsIn(['PREPARING', 'PACKED', 'SHIPPING', 'ARRIVED', 'DELIVERED', 'CANCELLED'])
  status!: 'PREPARING' | 'PACKED' | 'SHIPPING' | 'ARRIVED' | 'DELIVERED' | 'CANCELLED';

  /** Shipping carrier. Required when moving the order to SHIPPING. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  carrierName?: string;

  /** Carrier tracking code. Required when moving the order to SHIPPING. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  trackingCode?: string;

  /** Expected delivery date (ISO-8601). Optional. */
  @IsOptional()
  @IsISO8601()
  estimatedDelivery?: string;
}

/**
 * Standalone shipping/tracking update. The seller may attach or correct the
 * carrier information of an order that is already shipped.
 */
export class UpdateOrderTrackingDto {
  @IsString()
  @MaxLength(100)
  carrierName!: string;

  @IsString()
  @MaxLength(100)
  trackingCode!: string;

  @IsOptional()
  @IsISO8601()
  estimatedDelivery?: string;
}

/** Optional cancellation reason supplied by the cancelling user/seller. */
export class CancelOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
