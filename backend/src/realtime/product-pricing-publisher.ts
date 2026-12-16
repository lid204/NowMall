import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';
import { liveRoomName } from './realtime.constants.js';

export type ProductPricingUpdate = {
  productId: string;
  price: string;
  discountPercent: number;
  discountEndsAt: string | null;
  finalPrice: string;
};

export type ProductPricingUpdatedEvent = {
  livestreamId: string;
  products: ProductPricingUpdate[];
};

/**
 * Bridges committed product-discount changes to /live rooms.
 * Delivery is best-effort: Socket.IO failures never roll back durable writes.
 */
@Injectable()
export class ProductPricingPublisher {
  private readonly logger = new Logger(ProductPricingPublisher.name);
  private server: Server | null = null;

  attach(server: Server): void {
    this.server = server;
  }

  publish(events: ProductPricingUpdatedEvent[]): void {
    if (this.server == null) return;
    for (const event of events) {
      if (event.products.length === 0) continue;
      try {
        this.server
          .to(liveRoomName(event.livestreamId))
          .emit('live:product-pricing-updated', event);
      } catch (error) {
        this.logger.warn(
          `Realtime product pricing emit failed for ${event.livestreamId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }
}
