import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma as PrismaTypes, Shop } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { normalizedContainsPattern, normalizedSqlText } from '../common/search-normalization.js';
import { uniqueSlug } from '../common/slug.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminShopQueryDto } from './dto/admin-shop-query.dto.js';
import type { CreateShopDto } from './dto/create-shop.dto.js';
import type { UpdateShopDto } from './dto/update-shop.dto.js';

type AdminShop = Shop & {
  owner: { id: string; fullName: string; email: string };
};

type ShopIdRow = { id: string };
type CountRow = { total: bigint | number | string };

function adminShopSearchCondition(search: string | null | undefined): PrismaTypes.Sql | null {
  const pattern = normalizedContainsPattern(search);
  if (pattern == null) return null;

  return Prisma.sql`(
    ${normalizedSqlText(Prisma.sql`s.name`)} LIKE ${pattern} ESCAPE '\\\\'
    OR ${normalizedSqlText(Prisma.sql`u.fullName`)} LIKE ${pattern} ESCAPE '\\\\'
    OR ${normalizedSqlText(Prisma.sql`u.email`)} LIKE ${pattern} ESCAPE '\\\\'
  )`;
}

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
      const found = await this.prisma.shop.findUnique({
        where: { slug: candidate },
      });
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
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.logo !== undefined ? { logo: dto.logo?.trim() || null } : {}),
        ...(dto.returnAddress !== undefined ? { returnAddress: dto.returnAddress?.trim() || null } : {}),
        ...(dto.returnPhone !== undefined ? { returnPhone: dto.returnPhone?.trim() || null } : {}),
      },
    });
  }

  // ---- Admin ----

  async adminList(query: AdminShopQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;
    const searchCondition = adminShopSearchCondition(query.search);
    const conditions: PrismaTypes.Sql[] = [];

    if (query.status != null) conditions.push(Prisma.sql`s.status = ${query.status}`);
    if (searchCondition != null) conditions.push(searchCondition);

    const whereSql = conditions.length === 0 ? Prisma.empty : Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`;

    const [countRows, idRows] = await Promise.all([
      this.prisma.$queryRaw<CountRow[]>(Prisma.sql`
        SELECT COUNT(*) AS total
        FROM shops s
        INNER JOIN users u ON u.id = s.ownerId
        ${whereSql}
      `),
      this.prisma.$queryRaw<ShopIdRow[]>(Prisma.sql`
        SELECT s.id
        FROM shops s
        INNER JOIN users u ON u.id = s.ownerId
        ${whereSql}
        ORDER BY s.createdAt DESC, s.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `),
    ]);

    const ids = idRows.map(({ id }) => id);
    const unorderedRows =
      ids.length === 0
        ? []
        : await this.prisma.shop.findMany({
            where: { id: { in: ids } },
            include: {
              owner: { select: { id: true, fullName: true, email: true } },
            },
          });
    const rowsById = new Map(unorderedRows.map((shop) => [shop.id, shop]));
    const rows = ids.map((id) => rowsById.get(id)).filter((shop): shop is AdminShop => shop != null);
    const total = Number(countRows[0]?.total ?? 0);

    return {
      data: rows,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async adminFindById(id: string): Promise<AdminShop> {
    const shop = await this.prisma.shop.findUnique({
      where: { id },
      include: { owner: { select: { id: true, fullName: true, email: true } } },
    });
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
