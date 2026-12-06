import { Injectable, Logger } from '@nestjs/common';
import type { NotificationType, OrderStatus } from '@prisma/client';
import { UserEventsGateway } from './user-events.gateway.js';
import type {
  NotificationCreatedEvent,
  OrderUpdatedEvent,
} from './user-events.types.js';

/**
 * Post-commit realtime publisher. Every method is best-effort: durable state
 * is already committed and socket delivery failures must never turn a
 * successful business operation into an API error.
 */
@Injectable()
export class UserEventsPublisher {
  private readonly logger = new Logger(UserEventsPublisher.name);

  constructor(private readonly gateway: UserEventsGateway) {}

  publishOrderUpdated(userId: string, event: OrderUpdatedEvent): void {
    this.emit(`user:${userId}`, 'order:updated', event);
  }

  publishNotificationCreated(
    userId: string,
    event: NotificationCreatedEvent,
  ): void {
    this.emit(`user:${userId}`, 'notification:new', event);
  }

  publishRoleNotification(
    roles: readonly string[],
    event: NotificationCreatedEvent,
  ): void {
    for (const role of roles) {
      this.emit(`role:${role}`, 'notification:new', event);
    }
  }

  notificationEvent(
    notification: {
      id: string;
      type: NotificationType;
      link: string;
      createdAt?: Date;
    },
  ): NotificationCreatedEvent {
    return {
      notificationId: notification.id,
      notificationType: notification.type,
      link: notification.link,
      occurredAt: (notification.createdAt ?? new Date()).toISOString(),
    };
  }

  orderEvent(
    orderId: string,
    status: Extract<OrderStatus, 'ARRIVED' | 'DELIVERED'>,
    occurredAt = new Date(),
  ): OrderUpdatedEvent {
    return { orderId, status, occurredAt: occurredAt.toISOString() };
  }

  private emit(room: string, event: string, payload: unknown): void {
    try {
      this.gateway.server?.to(room).emit(event, payload);
    } catch (error) {
      this.logger.warn(
        `Realtime emit failed for ${room}/${event}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
