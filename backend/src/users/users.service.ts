import { Injectable, NotFoundException } from '@nestjs/common';
import type { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

type CreateUserInput = {
  email: string;
  passwordHash: string;
  fullName: string;
  role?: 'USER' | 'SELLER' | 'ADMIN';
};

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async create(data: CreateUserInput): Promise<User> {
    return this.prisma.user.create({
      data: {
        email: data.email.toLowerCase().trim(),
        passwordHash: data.passwordHash,
        fullName: data.fullName.trim(),
        role: data.role ?? 'USER',
      },
    });
  }

  async requireActiveById(id: string): Promise<User> {
    const user = await this.findById(id);
    if (user == null || !user.isActive) {
      throw new NotFoundException('User not found or inactive');
    }
    return user;
  }

  /** Password-only update: avoids exposing a generic arbitrary-field patch. */
  async updatePasswordHash(id: string, passwordHash: string): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data: { passwordHash },
    });
  }

  toSafeUser(user: User): Omit<User, 'passwordHash'> {
    const { passwordHash: _hash, ...safe } = user;
    return safe;
  }
}
