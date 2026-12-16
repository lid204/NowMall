import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminUsersService } from './admin-users.service.js';

const USER = {
  id: 'user-1',
  email: 'buyer@example.test',
  fullName: 'Nguyễn Văn A',
  role: 'USER' as const,
  isActive: true,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  shop: null,
};

function makePrisma() {
  const tx = {
    user: { findUnique: vi.fn(), update: vi.fn() },
    shop: { findUnique: vi.fn(), create: vi.fn() },
    wallet: { findUnique: vi.fn(), upsert: vi.fn() },
  };
  return {
    user: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    shop: { findUnique: vi.fn(), create: vi.fn() },
    wallet: { findUnique: vi.fn(), upsert: vi.fn() },
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    tx,
  };
}

describe('AdminUsersService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: AdminUsersService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new AdminUsersService(prisma as never);
  });

  it('lists safe user fields with search, role mapping and pagination', async () => {
    prisma.user.findMany.mockResolvedValue([USER]);
    prisma.user.count.mockResolvedValue(21);

    const result = await service.list({ search: 'Van', role: 'BUYER', page: 2, limit: 20 });

    expect(result.data[0]).toMatchObject({ id: 'user-1', role: 'BUYER' });
    expect(result.data[0]).not.toHaveProperty('passwordHash');
    expect(result.meta).toEqual({ page: 2, limit: 20, total: 21, totalPages: 2 });
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [{ fullName: { contains: 'Van' } }, { email: { contains: 'Van' } }],
          role: 'USER',
        },
        skip: 20,
        take: 20,
      }),
    );
  });

  it('atomically provisions shop and wallet when promoting a buyer to seller', async () => {
    const shop = { id: 'shop-1', name: "Nguyễn Văn A's Shop", slug: 'nguyen-van-a-s-shop', status: 'PENDING' };
    prisma.tx.user.findUnique.mockResolvedValue(USER);
    prisma.tx.user.update.mockResolvedValue({ ...USER, role: 'SELLER', shop });
    prisma.tx.shop.findUnique.mockResolvedValue(null);
    prisma.tx.shop.create.mockResolvedValue(shop);
    prisma.tx.wallet.findUnique.mockResolvedValue(null);
    prisma.tx.wallet.upsert.mockResolvedValue({ id: 'wallet-1' });

    const result = await service.updateRole('admin-1', 'user-1', 'SELLER');

    expect(result.user.role).toBe('SELLER');
    expect(result.provisioning).toMatchObject({
      shopCreated: true,
      walletCreated: true,
      shop: { id: 'shop-1' },
    });
    expect(prisma.tx.shop.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ ownerId: 'user-1', status: 'PENDING' }),
      }),
    );
    expect(prisma.tx.wallet.upsert).toHaveBeenCalledWith({
      where: { shopId: 'shop-1' },
      create: { shopId: 'shop-1' },
      update: {},
    });
  });

  it('reuses an existing shop and repairs a missing wallet', async () => {
    const shop = { id: 'shop-old', name: 'Old Shop', slug: 'old-shop', status: 'ACTIVE' };
    const seller = { ...USER, role: 'SELLER' as const, shop };
    prisma.tx.user.findUnique.mockResolvedValue(seller);
    prisma.tx.user.update.mockResolvedValue(seller);
    prisma.tx.shop.findUnique.mockResolvedValue(null);
    prisma.tx.wallet.findUnique.mockResolvedValue(null);
    prisma.tx.wallet.upsert.mockResolvedValue({ id: 'wallet-1' });

    const result = await service.updateRole('admin-1', 'user-1', 'SELLER');

    expect(prisma.tx.shop.create).not.toHaveBeenCalled();
    expect(result.provisioning.shopCreated).toBe(false);
    expect(result.provisioning.walletCreated).toBe(true);
  });

  it('allows assigning the ADMIN role without seller provisioning', async () => {
    const buyer = { ...USER, role: 'USER' as const };
    const admin = { ...buyer, role: 'ADMIN' as const };
    prisma.tx.user.findUnique.mockResolvedValue(buyer);
    prisma.tx.user.update.mockResolvedValue(admin);

    const result = await service.updateRole('admin-1', 'user-1', 'ADMIN');

    expect(result.user.role).toBe('ADMIN');
    expect(result.provisioning).toMatchObject({
      shopCreated: false,
      walletCreated: false,
      shop: null,
    });
    expect(prisma.tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { role: 'ADMIN' } }),
    );
    expect(prisma.tx.shop.create).not.toHaveBeenCalled();
    expect(prisma.tx.wallet.upsert).not.toHaveBeenCalled();
  });

  it('does not delete shop or wallet when demoting a seller', async () => {
    const shop = { id: 'shop-1', name: 'Shop', slug: 'shop', status: 'ACTIVE' };
    prisma.tx.user.findUnique.mockResolvedValue({ ...USER, role: 'SELLER', shop });
    prisma.tx.user.update.mockResolvedValue({ ...USER, role: 'USER', shop });

    const result = await service.updateRole('admin-1', 'user-1', 'BUYER');

    expect(result.user.role).toBe('BUYER');
    expect(result.user.shop).toEqual(shop);
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.tx.shop.create).not.toHaveBeenCalled();
  });

  it('blocks an admin from demoting or locking their own active account', async () => {
    const admin = { ...USER, id: 'admin-1', role: 'ADMIN' as const };
    prisma.tx.user.findUnique.mockResolvedValue(admin);
    prisma.user.findUnique.mockResolvedValue(admin);

    await expect(service.updateRole('admin-1', 'admin-1', 'BUYER')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.updateStatus('admin-1', 'admin-1', false)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('allows no-op self updates and rejects missing targets', async () => {
    const admin = { ...USER, id: 'admin-1', role: 'ADMIN' as const };
    prisma.tx.user.findUnique.mockResolvedValue(admin);
    prisma.tx.user.update.mockResolvedValue(admin);
    prisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(admin);
    prisma.user.update.mockResolvedValue(admin);

    await expect(service.updateRole('admin-1', 'admin-1', 'ADMIN')).resolves.toBeDefined();
    await expect(service.updateStatus('admin-1', 'missing', false)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('propagates provisioning failures so the transaction can roll back', async () => {
    prisma.tx.user.findUnique.mockResolvedValue(USER);
    prisma.tx.user.update.mockResolvedValue({ ...USER, role: 'SELLER' });
    prisma.tx.shop.findUnique.mockResolvedValue(null);
    prisma.tx.shop.create.mockRejectedValue(new Error('shop insert failed'));

    await expect(service.updateRole('admin-1', 'user-1', 'SELLER')).rejects.toThrow(
      'shop insert failed',
    );
  });
});
