import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationsService } from './notifications.service.js';

function makePrisma() {
  const prisma = {
    notification: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    notificationRead: {
      upsert: vi.fn(),
      createMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) => fn(prisma));
  return prisma;
}

describe('NotificationsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: NotificationsService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new NotificationsService(prisma as never);
  });

  it('merges personal and global promo notifications newest first with effective unread count', async () => {
    prisma.notification.findMany.mockResolvedValue([
      {
        id: 'global-read', userId: null, type: 'PROMO', title: 'Promo', message: 'Sale',
        link: '/products', isRead: false, createdAt: new Date('2026-11-19T12:00:00Z'), reads: [{ id: 'receipt1' }],
      },
      {
        id: 'personal-unread', userId: 'u1', type: 'ORDER', title: 'Order', message: 'Packed',
        link: '/orders/o1', isRead: false, createdAt: new Date('2026-11-19T11:00:00Z'), reads: [],
      },
    ]);

    prisma.notification.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)
      .mockResolvedValue(0);

    const result = await service.list('u1', 'USER');

    expect(prisma.notification.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { userId: 'u1' },
          {
            userId: null,
            type: 'PROMO',
            audience: { in: ['ALL', 'BUYER_AND_SELLER'] },
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { reads: { where: { userId: 'u1' }, select: { id: true }, take: 1 } },
    });
    expect(result.data.map((row) => ({ id: row.id, isRead: row.isRead }))).toEqual([
      { id: 'global-read', isRead: true },
      { id: 'personal-unread', isRead: false },
    ]);
    expect(result.unreadCount).toBe(1);
  });

  it('marks a personal notification read without creating a global receipt', async () => {
    prisma.notification.findFirst.mockResolvedValue({ id: 'n1', userId: 'u1', isRead: false });

    await expect(service.markRead('u1', 'USER', 'n1')).resolves.toMatchObject({ id: 'n1', isRead: true });

    expect(prisma.notification.update).toHaveBeenCalledWith({
      where: { id: 'n1' },
      data: { isRead: true },
    });
    expect(prisma.notificationRead.upsert).not.toHaveBeenCalled();
  });

  it('uses a per-user receipt when a global promo is read', async () => {
    prisma.notification.findFirst.mockResolvedValue({ id: 'promo1', userId: null, type: 'PROMO', isRead: false });

    await service.markRead('u1', 'USER', 'promo1');

    expect(prisma.notificationRead.upsert).toHaveBeenCalledWith({
      where: { notificationId_userId: { notificationId: 'promo1', userId: 'u1' } },
      create: { notificationId: 'promo1', userId: 'u1' },
      update: {},
    });
    expect(prisma.notification.update).not.toHaveBeenCalled();
  });

  it('does not expose another user personal notification', async () => {
    prisma.notification.findFirst.mockResolvedValue(null);
    await expect(service.markRead('u1', 'USER', 'other-user-notification')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('marks personal and all global promo notifications read in one transaction', async () => {
    prisma.notification.findMany.mockResolvedValue([{ id: 'promo1' }, { id: 'promo2' }]);

    await expect(service.markAllRead('u1', 'USER', 'ALL')).resolves.toEqual({
      unreadCount: 0,
      unreadByScope: { all: 0, order: 0, promo: 0 },
    });

    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', isRead: false },
      data: { isRead: true },
    });
    expect(prisma.notificationRead.createMany).toHaveBeenCalledWith({
      data: [
        { notificationId: 'promo1', userId: 'u1' },
        { notificationId: 'promo2', userId: 'u1' },
      ],
      skipDuplicates: true,
    });
  });

  it('writes order and promo helpers through the supplied transaction client', async () => {
    const tx = { notification: { create: vi.fn().mockResolvedValue({ id: 'n1' }) } };

    await service.createOrderNotification('u1', 'Paid', 'Order paid', '/orders/o1', tx as never);
    await service.createGlobalPromo('Live', 'Started', '/livestreams/l1', tx as never);

    expect(tx.notification.create).toHaveBeenNthCalledWith(1, {
      data: { userId: 'u1', type: 'ORDER', audience: 'ALL', title: 'Paid', message: 'Order paid', link: '/orders/o1' },
    });
    expect(tx.notification.create).toHaveBeenNthCalledWith(2, {
      data: { userId: null, type: 'PROMO', audience: 'ALL', title: 'Live', message: 'Started', link: '/livestreams/l1' },
    });
  });
});
