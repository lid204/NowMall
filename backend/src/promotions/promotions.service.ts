import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreatePromotionDto, UpdatePromotionStatusDto } from './dto/promotion.dto.js';

@Injectable()
export class PromotionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(dto: CreatePromotionDto) {
    if (dto.scope === 'SHOP' && !dto.shopId?.trim()) {
      throw new BadRequestException('shopId is required for SHOP promotions');
    }
    if (dto.discountType === 'PERCENT' && new Prisma.Decimal(dto.discountValue).gt(100)) {
      throw new BadRequestException('Percentage discount cannot exceed 100');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const promotion = await tx.promotion.create({
          data: {
            code: dto.code.trim().toUpperCase(),
            name: dto.name.trim(),
            discountType: dto.discountType,
            discountValue: new Prisma.Decimal(dto.discountValue),
            maxDiscount: dto.maxDiscount == null ? null : new Prisma.Decimal(dto.maxDiscount),
            minOrderAmount:
              dto.minOrderAmount == null ? null : new Prisma.Decimal(dto.minOrderAmount),
            discountBearer: dto.discountBearer,
            scope: dto.scope,
            shopId: dto.shopId?.trim() || null,
            status: dto.status ?? 'ACTIVE',
            usageLimit: dto.usageLimit,
          },
        });
        if (promotion.status === 'ACTIVE') {
          await this.notifications.createGlobalPromo(
            `Voucher mới: ${promotion.code}`,
            promotion.name,
            '/products',
            tx,
          );
        }
        return promotion;
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ConflictException('Promotion code already exists');
      }
      throw error;
    }
  }

  async updateStatus(id: string, dto: UpdatePromotionStatusDto) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.promotion.findUnique({ where: { id } });
      if (current == null) throw new NotFoundException('Promotion not found');
      if (current.status === dto.status) return current;

      const changed = await tx.promotion.updateMany({
        where: { id, status: current.status },
        data: { status: dto.status },
      });
      if (changed.count !== 1) {
        throw new ConflictException('Promotion status changed concurrently');
      }
      const updated = await tx.promotion.findUniqueOrThrow({ where: { id } });
      if (current.status === 'INACTIVE' && updated.status === 'ACTIVE') {
        await this.notifications.createGlobalPromo(
          `Voucher đã kích hoạt: ${updated.code}`,
          updated.name,
          '/products',
          tx,
        );
      }
      return updated;
    });
  }
}
