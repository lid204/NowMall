import { Injectable, NotFoundException } from '@nestjs/common';
import { type NotificationType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

type DbClient = PrismaService | Prisma.TransactionClient;

export type CreateNotificationInput = {
  userId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  link: string;
};

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const rows = await this.prisma.notification.findMany({
      where: {
        OR: [{ userId }, { userId: null, type: 'PROMO' }],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        reads: {
          where: { userId },
          select: { id: true },
          take: 1,
        },
      },
    });

    const data = rows.map(({ reads, ...notification }) => ({
      ...notification,
      isRead: notification.userId == null ? reads.length > 0 : notification.isRead,
    }));

    return {
      data,
      unreadCount: data.reduce((count, row) => count + (row.isRead ? 0 : 1), 0),
    };
  }

  async markRead(userId: string, notificationId: string) {
    const notification = await this.prisma.notification.findFirst({
      where: {
        id: notificationId,
        OR: [{ userId }, { userId: null, type: 'PROMO' }],
      },
    });
    if (notification == null) throw new NotFoundException('Notification not found');

    if (notification.userId == null) {
      await this.prisma.notificationRead.upsert({
        where: { notificationId_userId: { notificationId, userId } },
        create: { notificationId, userId },
        update: {},
      });
    } else if (!notification.isRead) {
      await this.prisma.notification.update({
        where: { id: notificationId },
        data: { isRead: true },
      });
    }

    return { ...notification, isRead: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.notification.updateMany({
        where: { userId, isRead: false },
        data: { isRead: true },
      });
      const globalPromos = await tx.notification.findMany({
        where: { userId: null, type: 'PROMO' },
        select: { id: true },
      });
      if (globalPromos.length > 0) {
        await tx.notificationRead.createMany({
          data: globalPromos.map((row) => ({ notificationId: row.id, userId })),
          skipDuplicates: true,
        });
      }
    });
    return { unreadCount: 0 };
  }

  create(input: CreateNotificationInput, client?: Prisma.TransactionClient) {
    const db: DbClient = client ?? this.prisma;
    return db.notification.create({
      data: {
        userId: input.userId ?? null,
        type: input.type,
        title: input.title,
        message: input.message,
        link: input.link,
      },
    });
  }

  createOrderNotification(
    userId: string,
    title: string,
    message: string,
    link: string,
    client?: Prisma.TransactionClient,
  ) {
    return this.create({ userId, type: 'ORDER', title, message, link }, client);
  }

  createGlobalPromo(
    title: string,
    message: string,
    link: string,
    client?: Prisma.TransactionClient,
  ) {
    return this.create({ type: 'PROMO', title, message, link }, client);
  }
}
