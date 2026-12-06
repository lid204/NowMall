import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CategoriesService } from './categories.service.js';

type MockPrisma = {
  category: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  product: { count: ReturnType<typeof vi.fn> };
};

function makePrisma(): MockPrisma {
  return {
    category: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    product: { count: vi.fn() },
  };
}

describe('CategoriesService', () => {
  let prisma: MockPrisma;
  let service: CategoriesService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new CategoriesService(prisma as never);
    vi.clearAllMocks();
  });

  it('creates category with unique slug', async () => {
    prisma.category.findUnique.mockResolvedValue(null);
    prisma.category.create.mockResolvedValue({ id: 'c1', slug: 'dien-thoai' });
    const result = await service.create({ name: 'Điện thoại' });
    expect(result.slug).toBe('dien-thoai');
    expect(prisma.category.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ slug: 'dien-thoai' }) }),
    );
  });

  it('appends -2 when slug collides', async () => {
    // First call for base exists, second for -2 free
    prisma.category.findUnique
      .mockResolvedValueOnce({ id: 'other', slug: 'dien-thoai' })
      .mockResolvedValueOnce(null);
    prisma.category.create.mockResolvedValue({ id: 'c2', slug: 'dien-thoai-2' });
    const result = await service.create({ name: 'Điện thoại' });
    expect(result.slug).toBe('dien-thoai-2');
  });

  it('public list filters status ACTIVE', async () => {
    prisma.category.findMany.mockResolvedValue([]);
    await service.listPublic();
    expect(prisma.category.findMany).toHaveBeenCalledWith({
      where: { status: 'ACTIVE' },
      orderBy: { name: 'asc' },
    });
  });

  it('deactivates instead of deleting when products reference category', async () => {
    prisma.category.findUnique.mockResolvedValue({ id: 'c1', status: 'ACTIVE' });
    prisma.product.count.mockResolvedValue(3);
    const result = await service.remove('c1');
    expect(result.deleted).toBe(false);
    expect(prisma.category.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { status: 'INACTIVE' },
    });
    expect(prisma.category.delete).not.toHaveBeenCalled();
  });

  it('hard-deletes empty category', async () => {
    prisma.category.findUnique.mockResolvedValue({ id: 'c1', status: 'ACTIVE' });
    prisma.product.count.mockResolvedValue(0);
    prisma.category.delete.mockResolvedValue({ id: 'c1' });
    const result = await service.remove('c1');
    expect(result.deleted).toBe(true);
    expect(prisma.category.delete).toHaveBeenCalledWith({ where: { id: 'c1' } });
  });

  it('404 for unknown category update', async () => {
    prisma.category.findUnique.mockResolvedValue(null);
    await expect(service.update('missing', { name: 'X' })).rejects.toThrow(NotFoundException);
  });
});
