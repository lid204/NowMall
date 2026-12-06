import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Shop } from '@prisma/client';
import { uniqueSlug } from '../common/slug.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateShopDto } from './dto/create-shop.dto.js';
import type { UpdateShopDto } from './dto/update-shop.dto.js';

@Injectable()
export class ShopsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Public catalog: only ACTIVE shops. */
  async listPublic(): Promise<Shop[]> {
    return this.prisma.shop.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Public detail: only ACTIVE shops — others are 404 (no existence leak). */
  async findPublicById(id: string): Promise<Shop> {
    const shop = await this.prisma.shop.findFirst({
      where: { id, status: 'ACTIVE' },
    });
    if (shop == null) {
      throw new NotFoundException('Shop not found');
    }
    return shop;
  }

  /** Seller's own shop — 404 if none. */
  async findByOwnerId(ownerId: string): Promise<Shop | null> {
    return this.prisma.shop.findUnique({ where: { ownerId } });
  }

  async requireShopByOwnerId(ownerId: string): Promise<Shop> {
    const shop = await this.findByOwnerId(ownerId);
    if (shop == null) {
      throw new NotFoundException('Shop not found for seller');
    }
    return shop;
  }

  async create(ownerId: string, dto: CreateShopDto): Promise<Shop> {
    const existing = await this.findByOwnerId(ownerId);
    if (existing != null) {
      throw new ConflictException('Seller already has a shop');
    }
    // Owner must be an active SELLER.
    const owner = await this.prisma.user.findUnique({ where: { id: ownerId } });
    if (owner == null || !owner.isActive) {
      throw new NotFoundException('User not found or inactive');
    }
    if (owner.role !== 'SELLER') {
      throw new ForbiddenException('Only sellers can create a shop');
    }
    const slug = await uniqueSlug(dto.name, async (candidate) => {
      const found = await this.prisma.shop.findUnique({ where: { slug: candidate } });
      return found != null;
    });
    return this.prisma.shop.create({
      data: {
        ownerId,
        name: dto.name.trim(),
        slug,
        description: dto.description?.trim() || null,
        logo: dto.logo?.trim() || null,
        status: 'PENDING',
      },
    });
  }

  async updateByOwner(ownerId: string, dto: UpdateShopDto): Promise<Shop> {
    const shop = await this.requireShopByOwnerId(ownerId);
    return this.prisma.shop.update({
      where: { id: shop.id },
      data: {
        ...(dto.name != null ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.logo !== undefined ? { logo: dto.logo?.trim() || null } : {}),
        ...(dto.returnAddress !== undefined
          ? { returnAddress: dto.returnAddress?.trim() || null }
          : {}),
        ...(dto.returnPhone !== undefined
          ? { returnPhone: dto.returnPhone?.trim() || null }
          : {}),
      },
    });
  }

  // ---- Admin ----

  private static readonly SHOP_STATUSES: Shop['status'][] = ['PENDING', 'ACTIVE', 'SUSPENDED'];

  async adminList(status?: string): Promise<Shop[]> {
    if (status != null && !(ShopsService.SHOP_STATUSES as string[]).includes(status)) {
      throw new BadRequestException(`Invalid shop status: ${status}`);
    }
    return this.prisma.shop.findMany({
      where: status != null ? { status: status as Shop['status'] } : {},
      orderBy: { createdAt: 'desc' },
    });
  }

  async adminFindById(id: string): Promise<Shop> {
    const shop = await this.prisma.shop.findUnique({ where: { id } });
    if (shop == null) {
      throw new NotFoundException('Shop not found');
    }
    return shop;
  }

  async adminUpdateStatus(id: string, status: Shop['status']): Promise<Shop> {
    await this.adminFindById(id);
    return this.prisma.shop.update({ where: { id }, data: { status } });
  }
}
