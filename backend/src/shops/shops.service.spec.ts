import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShopsService } from './shops.service.js';
import type { CreateShopDto } from './dto/create-shop.dto.js';

type MockPrisma = {
  shop: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  user: { findUnique: ReturnType<typeof vi.fn> };
};

function makePrisma(): MockPrisma {
  return {
    shop: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    user: { findUnique: vi.fn() },
  };
}

const OWNER = 'seller-owner-1';

describe('ShopsService', () => {
  let prisma: MockPrisma;
  let service: ShopsService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new ShopsService(prisma as never);
    vi.clearAllMocks();
  });

  it('creates a shop for an active SELLER', async () => {
    prisma.shop.findUnique.mockResolvedValue(null); // no existing shop / slug
    prisma.user.findUnique.mockResolvedValue({ id: OWNER, isActive: true, role: 'SELLER' });
    prisma.shop.create.mockResolvedValue({ id: 'shop1', ownerId: OWNER, slug: 'tech-store' });
    const dto: CreateShopDto = { name: 'Tech Store' };
    const result = await service.create(OWNER, dto);
    expect(result.slug).toBe('tech-store');
    expect(prisma.shop.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ownerId: OWNER }) }),
    );
  });

  it('rejects a second shop for the same seller (409)', async () => {
    prisma.shop.findUnique.mockResolvedValue({ id: 'existing', ownerId: OWNER });
    await expect(service.create(OWNER, { name: 'Second' })).rejects.toThrow(ConflictException);
  });

  it('404 when seller has no shop (requireShopByOwnerId)', async () => {
    prisma.shop.findUnique.mockResolvedValue(null);
    await expect(service.requireShopByOwnerId('no-seller')).rejects.toThrow(NotFoundException);
  });

  it('public list only returns ACTIVE shops', async () => {
    prisma.shop.findMany.mockResolvedValue([]);
    await service.listPublic();
    expect(prisma.shop.findMany).toHaveBeenCalledWith({
      where: { status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('public detail 404 for non-ACTIVE shop', async () => {
    prisma.shop.findFirst.mockResolvedValue(null);
    await expect(service.findPublicById('s1')).rejects.toThrow(NotFoundException);
    expect(prisma.shop.findFirst).toHaveBeenCalledWith({
      where: { id: 's1', status: 'ACTIVE' },
    });
  });

  it('rejects shop create for non-SELLER owner', async () => {
    prisma.shop.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({ id: OWNER, isActive: true, role: 'USER' });
    await expect(service.create(OWNER, { name: 'X' })).rejects.toThrow('Only sellers');
  });
});
