import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Role } from '@prisma/client';
import { uniqueSlug } from '../common/slug.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminUserQueryDto, AdminUserRole } from './dto/index.js';

const ADMIN_USER_SELECT = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  shop: { select: { id: true, name: true, slug: true, status: true } },
} satisfies Prisma.UserSelect;

type SelectedAdminUser = Prisma.UserGetPayload<{ select: typeof ADMIN_USER_SELECT }>;

type Provisioning = {
  shopCreated: boolean;
  walletCreated: boolean;
  shop: SelectedAdminUser['shop'];
};

function toDbRole(role: AdminUserRole): Role {
  return role === 'BUYER' ? 'USER' : role;
}

function toApiUser(user: SelectedAdminUser) {
  return {
    ...user,
    role: user.role === 'USER' ? ('BUYER' as const) : user.role,
  };
}

@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AdminUserQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();
    const role = query.role ?? 'ALL';
    const where: Prisma.UserWhereInput = {
      ...(search
        ? {
            OR: [{ fullName: { contains: search } }, { email: { contains: search } }],
          }
        : {}),
      ...(role === 'ALL' ? {} : { role: toDbRole(role) }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: ADMIN_USER_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: rows.map(toApiUser),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async updateRole(actorId: string, targetId: string, role: AdminUserRole) {
    const dbRole = toDbRole(role);
    const result = await this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({
        where: { id: targetId },
        select: ADMIN_USER_SELECT,
      });
      if (current == null) throw new NotFoundException('User not found');
      if (targetId === actorId && current.role === 'ADMIN' && dbRole !== 'ADMIN') {
        throw new ForbiddenException('You cannot demote your own active admin account');
      }

      let shop = current.shop;
      let shopCreated = false;
      let walletCreated = false;

      const updated = await tx.user.update({
        where: { id: targetId },
        data: { role: dbRole },
        select: ADMIN_USER_SELECT,
      });

      if (dbRole === 'SELLER') {
        if (shop == null) {
          const shopName = `${current.fullName.trim() || 'Seller'}'s Shop`;
          const slug = await uniqueSlug(shopName, async (candidate) => {
            const found = await tx.shop.findUnique({
              where: { slug: candidate },
              select: { id: true },
            });
            return found != null;
          });
          shop = await tx.shop.create({
            data: { ownerId: targetId, name: shopName, slug, status: 'PENDING' },
            select: { id: true, name: true, slug: true, status: true },
          });
          shopCreated = true;
        }

        const existingWallet = await tx.wallet.findUnique({
          where: { shopId: shop.id },
          select: { id: true },
        });
        await tx.wallet.upsert({
          where: { shopId: shop.id },
          create: { shopId: shop.id },
          update: {},
        });
        walletCreated = existingWallet == null;
      }

      const provisioning: Provisioning = { shopCreated, walletCreated, shop };
      return {
        user: toApiUser({ ...updated, shop }),
        provisioning,
      };
    });

    return result;
  }

  async updateStatus(actorId: string, targetId: string, isActive: boolean) {
    const current = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: ADMIN_USER_SELECT,
    });
    if (current == null) throw new NotFoundException('User not found');
    if (targetId === actorId && current.isActive && !isActive) {
      throw new ForbiddenException('You cannot lock your own active admin account');
    }

    const updated = await this.prisma.user.update({
      where: { id: targetId },
      data: { isActive },
      select: ADMIN_USER_SELECT,
    });
    return { user: toApiUser(updated) };
  }
}
