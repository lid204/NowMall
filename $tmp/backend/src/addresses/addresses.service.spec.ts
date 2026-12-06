import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AddressesService } from './addresses.service.js';

function address(overrides: Record<string, unknown> = {}) {
  return {
    id: 'addr1',
    userId: 'u1',
    receiverName: 'Nguyễn Văn A',
    phoneNumber: '0900000000',
    province: 'Hà Nội',
    district: 'Cầu Giấy',
    ward: 'Dịch Vọng',
    streetAddress: 'Số 1 đường Láng',
    isDefault: false,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...overrides,
  };
}

function makePrisma() {
  return {
    userAddress: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    $transaction: vi.fn(),
  };
}

describe('AddressesService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: AddressesService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new AddressesService(prisma as never);
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
    prisma.userAddress.updateMany.mockResolvedValue({ count: 1 });
  });

  it('lists only addresses of the authenticated user', async () => {
    prisma.userAddress.findMany.mockResolvedValue([address()]);
    const rows = await service.list('u1');
    expect(rows).toHaveLength(1);
    expect(prisma.userAddress.findMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  });

  it('returns an owned address', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(address());
    const row = await service.findOne('u1', 'addr1');
    expect(row.id).toBe('addr1');
    expect(prisma.userAddress.findFirst).toHaveBeenCalledWith({
      where: { id: 'addr1', userId: 'u1' },
    });
  });

  it('hides another user address as not found', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(null);
    await expect(service.findOne('u2', 'addr1')).rejects.toThrow(NotFoundException);
  });

  it('creates the first address as the default', async () => {
    prisma.userAddress.count.mockResolvedValue(0);
    prisma.userAddress.create.mockResolvedValue(address());
    prisma.userAddress.update.mockResolvedValue(address({ isDefault: true }));
    prisma.userAddress.findUniqueOrThrow.mockResolvedValue(address({ isDefault: true }));

    const row = await service.create('u1', {
      receiverName: ' Nguyễn Văn A ',
      phoneNumber: ' 0900000000 ',
      province: ' Hà Nội ',
      district: ' Cầu Giấy ',
      ward: ' Dịch Vọng ',
      streetAddress: ' Số 1 đường Láng ',
    });

    expect(row.isDefault).toBe(true);
    expect(prisma.userAddress.create).toHaveBeenCalledWith({
      data: {
        userId: 'u1',
        receiverName: 'Nguyễn Văn A',
        phoneNumber: '0900000000',
        province: 'Hà Nội',
        district: 'Cầu Giấy',
        ward: 'Dịch Vọng',
        streetAddress: 'Số 1 đường Láng',
        isDefault: false,
      },
    });
    expect(prisma.userAddress.update).toHaveBeenCalledWith({
      where: { id: 'addr1' },
      data: { isDefault: true },
    });
  });

  it('makes an explicitly-default address the only default atomically', async () => {
    prisma.userAddress.count.mockResolvedValue(3);
    prisma.userAddress.create.mockResolvedValue(address({ id: 'addr2' }));
    prisma.userAddress.update.mockResolvedValue(address({ id: 'addr2', isDefault: true }));
    prisma.userAddress.findUniqueOrThrow.mockResolvedValue(address({ id: 'addr2', isDefault: true }));

    await service.create('u1', {
      receiverName: 'B',
      phoneNumber: '0900000001',
      province: 'HCM',
      district: '1',
      ward: 'Bến Nghé',
      streetAddress: '2 Lê Lợi',
      isDefault: true,
    });

    expect(prisma.userAddress.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', isDefault: true, id: { not: 'addr2' } },
      data: { isDefault: false },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('updates only an address owned by the user', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(address());
    prisma.userAddress.update.mockResolvedValue(address({ ward: 'Quan Hoa' }));
    prisma.userAddress.findUniqueOrThrow.mockResolvedValue(address({ ward: 'Quan Hoa' }));

    const row = await service.update('u1', 'addr1', { ward: ' Quan Hoa ' });

    expect(row.ward).toBe('Quan Hoa');
    expect(prisma.userAddress.findFirst).toHaveBeenCalledWith({
      where: { id: 'addr1', userId: 'u1' },
    });
    expect(prisma.userAddress.update).toHaveBeenCalledWith({
      where: { id: 'addr1' },
      data: { ward: 'Quan Hoa' },
    });
  });

  it('rejects updating another user address', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(null);
    await expect(service.update('u2', 'addr1', { ward: 'Other' })).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.userAddress.update).not.toHaveBeenCalled();
  });

  it('sets a default address atomically and scopes it to the user', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(address({ id: 'addr2' }));
    prisma.userAddress.update.mockResolvedValue(address({ id: 'addr2', isDefault: true }));
    prisma.userAddress.findUniqueOrThrow.mockResolvedValue(address({ id: 'addr2', isDefault: true }));

    const row = await service.setDefault('u1', 'addr2');

    expect(row.isDefault).toBe(true);
    expect(prisma.userAddress.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', isDefault: true, id: { not: 'addr2' } },
      data: { isDefault: false },
    });
  });

  it('deletes an owned non-default address without touching defaults', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(address({ isDefault: false }));
    prisma.userAddress.delete.mockResolvedValue(address());

    const result = await service.remove('u1', 'addr1');

    expect(result).toEqual({ id: 'addr1' });
    expect(prisma.userAddress.delete).toHaveBeenCalledWith({ where: { id: 'addr1' } });
    expect(prisma.userAddress.update).not.toHaveBeenCalled();
  });

  it('promotes another address after deleting the default', async () => {
    prisma.userAddress.findFirst
      .mockResolvedValueOnce(address({ isDefault: true }))
      .mockResolvedValueOnce(address({ id: 'addr2', isDefault: false }));
    prisma.userAddress.delete.mockResolvedValue(address({ isDefault: true }));
    prisma.userAddress.update.mockResolvedValue(address({ id: 'addr2', isDefault: true }));

    await service.remove('u1', 'addr1');

    expect(prisma.userAddress.update).toHaveBeenCalledWith({
      where: { id: 'addr2' },
      data: { isDefault: true },
    });
  });

  it('rejects deleting another user address', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(null);
    await expect(service.remove('u2', 'addr1')).rejects.toThrow(NotFoundException);
    expect(prisma.userAddress.delete).not.toHaveBeenCalled();
  });

  it('resolves a requested address only when owned by the user', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(address());
    const snapshot = await service.resolveForCheckout('u1', 'addr1');
    expect(snapshot).toEqual({
      addressId: 'addr1',
      receiverName: 'Nguyễn Văn A',
      phoneNumber: '0900000000',
      province: 'Hà Nội',
      district: 'Cầu Giấy',
      ward: 'Dịch Vọng',
      streetAddress: 'Số 1 đường Láng',
    });
    expect(prisma.userAddress.findFirst).toHaveBeenCalledWith({
      where: { id: 'addr1', userId: 'u1' },
    });
  });

  it('rejects a requested address owned by another user', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(null);
    await expect(service.resolveForCheckout('u2', 'addr1')).rejects.toThrow(NotFoundException);
  });

  it('uses the authenticated user default when no address id is given', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(address({ isDefault: true }));
    const snapshot = await service.resolveForCheckout('u1');
    expect(snapshot?.addressId).toBe('addr1');
    expect(prisma.userAddress.findFirst).toHaveBeenCalledWith({
      where: { userId: 'u1', isDefault: true },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('returns null when the user has no default address', async () => {
    prisma.userAddress.findFirst.mockResolvedValue(null);
    await expect(service.resolveForCheckout('u1')).resolves.toBeNull();
  });
});
