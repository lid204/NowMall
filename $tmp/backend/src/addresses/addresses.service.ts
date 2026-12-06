import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateAddressDto, UpdateAddressDto } from './dto/address.dto.js';

/** Immutable snapshot stored on an order at payment time. */
export type AddressSnapshot = {
  addressId: string;
  receiverName: string;
  phoneNumber: string;
  province: string;
  district: string;
  ward: string;
  streetAddress: string;
};

/**
 * User-scoped address book.
 *
 * Every read/write is filtered by the authenticated `userId`, so one user can
 * never observe or mutate another user's address. The "single default" rule is
 * enforced inside a transaction: the current default is demoted and the new
 * default is promoted within the same unit of work, so a user never ends up
 * with two defaults (or none, when promoting).
 */
@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const rows = await this.prisma.userAddress.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return rows;
  }

  async findOne(userId: string, id: string) {
    const address = await this.prisma.userAddress.findFirst({ where: { id, userId } });
    if (address == null) throw new NotFoundException('Address not found');
    return address;
  }

  /**
   * Resolve the address used for checkout: the requested one (must belong to
   * the user) or the user's default. Returns null when the user has none.
   */
  async resolveForCheckout(userId: string, addressId?: string): Promise<AddressSnapshot | null> {
    const address =
      addressId != null && addressId !== ''
        ? await this.prisma.userAddress.findFirst({ where: { id: addressId, userId } })
        : await this.prisma.userAddress.findFirst({
            where: { userId, isDefault: true },
            orderBy: { createdAt: 'desc' },
          });

    if (address == null) {
      if (addressId != null && addressId !== '') {
        throw new NotFoundException('Address not found');
      }
      return null;
    }

    return {
      addressId: address.id,
      receiverName: address.receiverName,
      phoneNumber: address.phoneNumber,
      province: address.province,
      district: address.district,
      ward: address.ward,
      streetAddress: address.streetAddress,
    };
  }

  async create(userId: string, dto: CreateAddressDto) {
    const txHost = this.prisma as unknown as PrismaClient;
    return txHost.$transaction(async (tx) => {
      const isFirst = (await tx.userAddress.count({ where: { userId } })) === 0;
      const makeDefault = dto.isDefault === true || isFirst;

      const created = await tx.userAddress.create({
        data: {
          userId,
          receiverName: dto.receiverName.trim(),
          phoneNumber: dto.phoneNumber.trim(),
          province: dto.province.trim(),
          district: dto.district.trim(),
          ward: dto.ward.trim(),
          streetAddress: dto.streetAddress.trim(),
          isDefault: false,
        },
      });

      if (makeDefault) {
        await this.promoteDefault(tx, userId, created.id);
      }
      return tx.userAddress.findUniqueOrThrow({ where: { id: created.id } });
    });
  }

  async update(userId: string, id: string, dto: UpdateAddressDto) {
    const txHost = this.prisma as unknown as PrismaClient;
    return txHost.$transaction(async (tx) => {
      const existing = await tx.userAddress.findFirst({ where: { id, userId } });
      if (existing == null) throw new NotFoundException('Address not found');

      await tx.userAddress.update({
        where: { id: existing.id },
        data: {
          ...(dto.receiverName !== undefined ? { receiverName: dto.receiverName.trim() } : {}),
          ...(dto.phoneNumber !== undefined ? { phoneNumber: dto.phoneNumber.trim() } : {}),
          ...(dto.province !== undefined ? { province: dto.province.trim() } : {}),
          ...(dto.district !== undefined ? { district: dto.district.trim() } : {}),
          ...(dto.ward !== undefined ? { ward: dto.ward.trim() } : {}),
          ...(dto.streetAddress !== undefined ? { streetAddress: dto.streetAddress.trim() } : {}),
        },
      });

      if (dto.isDefault === true) {
        await this.promoteDefault(tx, userId, existing.id);
      }
      return tx.userAddress.findUniqueOrThrow({ where: { id: existing.id } });
    });
  }

  async setDefault(userId: string, id: string) {
    const txHost = this.prisma as unknown as PrismaClient;
    return txHost.$transaction(async (tx) => {
      const existing = await tx.userAddress.findFirst({ where: { id, userId } });
      if (existing == null) throw new NotFoundException('Address not found');
      await this.promoteDefault(tx, userId, existing.id);
      return tx.userAddress.findUniqueOrThrow({ where: { id: existing.id } });
    });
  }

  async remove(userId: string, id: string) {
    const txHost = this.prisma as unknown as PrismaClient;
    return txHost.$transaction(async (tx) => {
      const existing = await tx.userAddress.findFirst({ where: { id, userId } });
      if (existing == null) throw new NotFoundException('Address not found');

      await tx.userAddress.delete({ where: { id: existing.id } });

      // Deleting the default must not leave the user without one: promote the
      // most recently created remaining address.
      if (existing.isDefault) {
        const next = await tx.userAddress.findFirst({
          where: { userId },
          orderBy: { createdAt: 'desc' },
        });
        if (next != null) {
          await tx.userAddress.update({
            where: { id: next.id },
            data: { isDefault: true },
          });
        }
      }
      return { id: existing.id };
    });
  }

  /**
   * Demote every other default of this user, then promote the target. Called
   * only from inside a transaction so the intermediate state is never visible.
   */
  private async promoteDefault(
    tx: Prisma.TransactionClient,
    userId: string,
    addressId: string,
  ): Promise<void> {
    await tx.userAddress.updateMany({
      where: { userId, isDefault: true, id: { not: addressId } },
      data: { isDefault: false },
    });
    await tx.userAddress.update({
      where: { id: addressId },
      data: { isDefault: true },
    });
  }
}
