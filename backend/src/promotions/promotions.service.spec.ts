import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PromotionsService } from './promotions.service.js';

function makePrisma() {
  const prisma = {
    promotion: {
      create: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) => fn(prisma));
  return prisma;
}

function dto(overrides: Record<string, unknown> = {}) {
  return {
    code: ' save10 ',
    name: 'Save ten',
    discountType: 'AMOUNT' as const,
    discountValue: '10000',
    discountBearer: 'ADMIN' as const,
    scope: 'ALL' as const,
    status: 'ACTIVE' as const,
    ...overrides,
  };
}

describe('PromotionsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let notifications: { createGlobalPromo: ReturnType<typeof vi.fn> };
  let service: PromotionsService;

  beforeEach(() => {
    prisma = makePrisma();
    notifications = { createGlobalPromo: vi.fn().mockResolvedValue({ id: 'n1' }) };
    service = new PromotionsService(prisma as never, notifications as never);
  });

  it('creates an active voucher and its global promo in the same transaction', async () => {
    prisma.promotion.create.mockResolvedValue({ id: 'p1', code: 'SAVE10', name: 'Save ten', status: 'ACTIVE' });

    const result = await service.create(dto());

    expect(result.code).toBe('SAVE10');
    expect(prisma.promotion.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ code: 'SAVE10', status: 'ACTIVE' }) }),
    );
    expect(notifications.createGlobalPromo).toHaveBeenCalledWith(
      'Voucher mới: SAVE10',
      'Save ten',
      '/products',
      prisma,
    );
  });

  it('does not notify when a voucher is created inactive', async () => {
    prisma.promotion.create.mockResolvedValue({ id: 'p1', code: 'SAVE10', name: 'Save ten', status: 'INACTIVE' });

    await service.create(dto({ status: 'INACTIVE' }));

    expect(notifications.createGlobalPromo).not.toHaveBeenCalled();
  });

  it('notifies exactly once for INACTIVE to ACTIVE and not for ACTIVE to ACTIVE', async () => {
    prisma.promotion.findUnique.mockResolvedValueOnce({ id: 'p1', code: 'SAVE10', name: 'Save ten', status: 'INACTIVE' });
    prisma.promotion.updateMany.mockResolvedValue({ count: 1 });
    prisma.promotion.findUniqueOrThrow.mockResolvedValue({ id: 'p1', code: 'SAVE10', name: 'Save ten', status: 'ACTIVE' });

    await service.updateStatus('p1', { status: 'ACTIVE' });

    expect(notifications.createGlobalPromo).toHaveBeenCalledTimes(1);
    expect(notifications.createGlobalPromo).toHaveBeenCalledWith(
      'Voucher đã kích hoạt: SAVE10',
      'Save ten',
      '/products',
      prisma,
    );

    prisma.promotion.findUnique.mockResolvedValueOnce({ id: 'p1', code: 'SAVE10', name: 'Save ten', status: 'ACTIVE' });
    await service.updateStatus('p1', { status: 'ACTIVE' });
    expect(notifications.createGlobalPromo).toHaveBeenCalledTimes(1);
  });

  it('validates shop scope and percentage bounds', async () => {
    await expect(service.create(dto({ scope: 'SHOP', shopId: ' ' }))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.create(dto({ discountType: 'PERCENT', discountValue: '100.01' })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('maps unique conflicts, missing promotions, and CAS races to clear errors', async () => {
    prisma.$transaction.mockRejectedValueOnce(Object.assign(new Error('duplicate'), { code: 'P2002' }));
    await expect(service.create(dto())).rejects.toBeInstanceOf(ConflictException);

    prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) => fn(prisma));
    prisma.promotion.findUnique.mockResolvedValueOnce(null);
    await expect(service.updateStatus('missing', { status: 'ACTIVE' })).rejects.toBeInstanceOf(
      NotFoundException,
    );

    prisma.promotion.findUnique.mockResolvedValueOnce({ id: 'p1', status: 'INACTIVE' });
    prisma.promotion.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.updateStatus('p1', { status: 'ACTIVE' })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
