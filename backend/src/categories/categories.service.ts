import { Injectable, NotFoundException } from '@nestjs/common';
import type { Category } from '@prisma/client';
import { slugifyVi, uniqueSlug } from '../common/slug.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateCategoryDto } from './dto/create-category.dto.js';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Public: only ACTIVE categories. */
  async listPublic(): Promise<Category[]> {
    return this.prisma.category.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { name: 'asc' },
    });
  }

  async findPublicById(id: string): Promise<Category> {
    const category = await this.prisma.category.findFirst({
      where: { id, status: 'ACTIVE' },
    });
    if (category == null) {
      throw new NotFoundException('Category not found');
    }
    return category;
  }

  /** Ensure a category exists and is ACTIVE (for product create/update). */
  async requireActive(id: string): Promise<Category> {
    return this.findPublicById(id);
  }

  async create(dto: CreateCategoryDto): Promise<Category> {
    const slug = await uniqueSlug(dto.name, async (candidate) => {
      const found = await this.prisma.category.findUnique({ where: { slug: candidate } });
      return found != null;
    });
    return this.prisma.category.create({
      data: {
        name: dto.name.trim(),
        slug,
        description: dto.description?.trim() || null,
        imageUrl: dto.imageUrl?.trim() || null,
      },
    });
  }

  async listAdmin(): Promise<Category[]> {
    return this.prisma.category.findMany({ orderBy: { name: 'asc' } });
  }

  async update(
    id: string,
    dto: { name?: string; description?: string; imageUrl?: string },
  ): Promise<Category> {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (existing == null) {
      throw new NotFoundException('Category not found');
    }
    let slug: string | undefined;
    if (dto.name != null) {
      const newBase = slugifyVi(dto.name);
      if (newBase !== existing.slug) {
        slug = await uniqueSlug(
          dto.name,
          async (candidate) => {
            const found = await this.prisma.category.findUnique({ where: { slug: candidate } });
            return found != null && found.id !== id;
          },
        );
      }
    }
    return this.prisma.category.update({
      where: { id },
      data: {
        ...(dto.name != null ? { name: dto.name.trim() } : {}),
        ...(slug != null ? { slug } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl?.trim() || null } : {}),
      },
    });
  }

  async updateStatus(id: string, status: Category['status']): Promise<Category> {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (existing == null) {
      throw new NotFoundException('Category not found');
    }
    return this.prisma.category.update({ where: { id }, data: { status } });
  }

  /**
   * Soft-delete if products reference this category; hard-delete only when unused.
   * Never cascade-deletes products.
   */
  async remove(id: string): Promise<{ id: string; deleted: boolean }> {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (existing == null) {
      throw new NotFoundException('Category not found');
    }
    const productCount = await this.prisma.product.count({ where: { categoryId: id } });
    if (productCount > 0) {
      await this.prisma.category.update({ where: { id }, data: { status: 'INACTIVE' } });
      return { id, deleted: false };
    }
    await this.prisma.category.delete({ where: { id } });
    return { id, deleted: true };
  }
  listCate(){
    return this.prisma.category.findMany();
  }
  createCate(dto: any){
    return this.prisma.category.create({data:{name:dto.name,slug:'cat-'+Date.now()}})
  }
  removeCata(id:string){
    return this.prisma.category.delete({where:{id}})
  }
}
