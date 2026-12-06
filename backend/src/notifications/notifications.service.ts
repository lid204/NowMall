import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type NotificationAudience,
  type NotificationType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

export type NotificationScope = 'ALL' | 'ORDER' | 'PROMO';
type DbClient = PrismaService | Prisma.TransactionClient;

export type CreateNotificationInput = {
  userId?: string | null;
  type: NotificationType;
  audience?: NotificationAudience;
  title: string;
  message: string;
  link: string;
};

function scopeType(scope: NotificationScope): NotificationType | undefined {
  return scope === 'ALL' ? undefined : scope;
}

function audienceWhere(role: string): Prisma.NotificationWhereInput {
  if (role === 'ADMIN') return { audience: 'ALL' };
  return { audience: { in: ['ALL', 'BUYER_AND_SELLER'] } };
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, role: string) {
    const visibleWhere = this.visibleWhere(userId, role);
    const [rows, unreadByScope] = await Promise.all([
      this.prisma.notification.findMany({
        where: visibleWhere,
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          reads: {
            where: { userId },
            select: { id: true },
            take: 1,
          },
        },
      }),
      this.unreadCounts(userId, role),
    ]);

    const data = rows.map(({ reads, ...notification }) => ({
      ...notification,
      isRead:
        notification.userId == null
          ? reads.length > 0
          : notification.isRead,
    }));

    return {
      data,
      unreadCount: unreadByScope.all,
      unreadByScope,
    };
  }

  async markRead(
    userId: string,
    role: string,
    notificationId: string,
  ) {
    const notification = await this.prisma.notification.findFirst({
      where: {
        id: notificationId,
        ...this.visibleWhere(userId, role),
      },
    });
    if (notification == null) {
      throw new NotFoundException('Notification not found');
    }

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

  async markAllRead(
    userId: string,
    role: string,
    scope: NotificationScope,
  ) {
    const type = scopeType(scope);
    await this.prisma.$transaction(async (tx) => {
      await tx.notification.updateMany({
        where: {
          userId,
          isRead: false,
          ...(type == null ? {} : { type }),
        },
        data: { isRead: true },
      });

      const globalRows = await tx.notification.findMany({
        where: {
          userId: null,
          type: type ?? 'PROMO',
          ...(type == null ? { type: 'PROMO' as const } : {}),
          ...audienceWhere(role),
        },
        select: { id: true },
      });
      if (globalRows.length > 0) {
        await tx.notificationRead.createMany({
          data: globalRows.map((row) => ({
            notificationId: row.id,
            userId,
          })),
          skipDuplicates: true,
        });
      }
    });

    const unreadByScope = await this.unreadCounts(userId, role);
    return { unreadCount: unreadByScope.all, unreadByScope };
  }

  create(
    input: CreateNotificationInput,
    client?: Prisma.TransactionClient,
  ) {
    const db: DbClient = client ?? this.prisma;
    return db.notification.create({
      data: {
        userId: input.userId ?? null,
        type: input.type,
        audience: input.audience ?? 'ALL',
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
    return this.create(
      { userId, type: 'ORDER', title, message, link },
      client,
    );
  }

  createGlobalPromo(
    title: string,
    message: string,
    link: string,
    client?: Prisma.TransactionClient,
    audience: NotificationAudience = 'ALL',
  ) {
    return this.create(
      { type: 'PROMO', audience, title, message, link },
      client,
    );
  }

  private visibleWhere(
    userId: string,
    role: string,
  ): Prisma.NotificationWhereInput {
    return {
      OR: [
        { userId },
        {
          userId: null,
          type: 'PROMO',
          ...audienceWhere(role),
        },
      ],
    };
  }

  private async unreadCounts(userId: string, role: string) {
    const count = (type?: NotificationType) =>
      this.prisma.notification.count({
        where: {
          ...(type == null ? {} : { type }),
          OR: [
            { userId, isRead: false },
            {
              userId: null,
              type: 'PROMO',
              ...audienceWhere(role),
              reads: { none: { userId } },
            },
          ],
        },
      });

    const [all, order, promo] = await Promise.all([
      count(),
      count('ORDER'),
      count('PROMO'),
    ]);
    return { all, order, promo };
  }
}
