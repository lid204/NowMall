import type { NotificationType, OrderStatus } from '@prisma/client';

export type OrderUpdatedEvent = {
  orderId: string;
  status: Extract<OrderStatus, 'ARRIVED' | 'DELIVERED'>;
  occurredAt: string;
};

export type NotificationCreatedEvent = {
  notificationId: string;
  notificationType: NotificationType;
  link: string;
  occurredAt: string;
};
