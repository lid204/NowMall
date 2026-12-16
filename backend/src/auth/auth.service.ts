import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import type { User } from '@prisma/client';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { TokenService, type JwtPayload } from './token.service.js';
import { MailService } from '../mail/mail.service.js';
import {
  PASSWORD_RESET_TTL_SECONDS,
  RedisService,
} from '../realtime/redis.service.js';
import { UsersService } from '../users/users.service.js';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly tokenService: TokenService,
    private readonly redis: RedisService,
    private readonly mail: MailService,
  ) {}

  private static readonly BCRYPT_COST = 10;
  private static readonly FORGOT_RATE_WINDOW_SECONDS = 15 * 60;
  private static readonly FORGOT_RATE_LIMIT = 5;

  async register(dto: RegisterDto): Promise<AuthUser> {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, AuthService.BCRYPT_COST);
    const user = await this.usersService.create({
      email,
      passwordHash,
      fullName: dto.fullName,
      role: 'USER',
    });

    return this.toAuthUser(user);
  }

  async login(dto: LoginDto): Promise<AuthTokens & { user: AuthUser }> {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = this.issueTokens(user);
    return { ...tokens, user: this.toAuthUser(user) };
  }

  async refresh(dto: RefreshDto): Promise<AuthTokens> {
    let payload: JwtPayload;
    try {
      payload = this.tokenService.verifyRefreshToken(dto.refreshToken);
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.usersService.requireActiveById(payload.sub);
    return this.issueTokens(user);
  }

  async logout(_dto: RefreshDto): Promise<{ loggedOut: true }> {
    return { loggedOut: true };
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.usersService.requireActiveById(userId);
    return this.toAuthUser(user);
  }

  /**
   * Secondary finance gate verification. Invalid accounts and bad passwords
   * intentionally share the same generic 401 response.
   */
  async verifyPassword(userId: string, password: string): Promise<{ verified: true }> {
    let user: User;
    try {
      user = await this.usersService.requireActiveById(userId);
    } catch {
      throw new UnauthorizedException('Invalid credentials');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }
    return { verified: true };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const user = await this.usersService.requireActiveById(userId);
    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      // 400 (not 401): the frontend authed() wrapper retries once on 401 by
      // refreshing tokens; a wrong current password is not a token failure.
      throw new BadRequestException('Mật khẩu hiện tại không đúng.');
    }

    const passwordHash = await bcrypt.hash(newPassword, AuthService.BCRYPT_COST);
    await this.usersService.updatePasswordHash(userId, passwordHash);
    return { message: 'Đổi mật khẩu thành công.' };
  }

  async forgotPassword(
    email: string,
  ): Promise<{ message: string; devOtp?: string }> {
    const normalized = email.toLowerCase().trim();
    const user = await this.usersService.findByEmail(normalized);
    if (user == null || !user.isActive) {
      throw new NotFoundException(
        'Không tìm thấy tài khoản đang hoạt động với email này.',
      );
    }

    const attempts = await this.redis.incrPasswordResetRateLimit(
      normalized,
      AuthService.FORGOT_RATE_WINDOW_SECONDS,
    );
    if (attempts == null) {
      throw new ServiceUnavailableException(
        'Dịch vụ đặt lại mật khẩu tạm thời không khả dụng.',
      );
    }
    if (attempts > AuthService.FORGOT_RATE_LIMIT) {
      throw new HttpException(
        'Bạn đã yêu cầu mã quá nhiều lần. Vui lòng thử lại sau 15 phút.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!this.mail.isConfigured() && this.mail.isStrictDeliveryRequired()) {
      throw new ServiceUnavailableException(
        'Dịch vụ gửi email chưa được cấu hình.',
      );
    }

    const otp = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const stored = await this.redis.storePasswordResetOtp(
      normalized,
      otp,
      PASSWORD_RESET_TTL_SECONDS,
    );
    if (!stored) {
      throw new ServiceUnavailableException(
        'Dịch vụ đặt lại mật khẩu tạm thời không khả dụng.',
      );
    }

    if (this.mail.isConfigured()) {
      try {
        await this.mail.sendPasswordResetOtp(
          normalized,
          otp,
          PASSWORD_RESET_TTL_SECONDS / 60,
        );
      } catch {
        await this.redis.deletePasswordResetOtp(normalized);
        throw new ServiceUnavailableException(
          'Không gửi được email xác nhận. Vui lòng thử lại sau.',
        );
      }
      return { message: 'Mã OTP đã được gửi đến email của bạn.' };
    }

    // Non-strict development fallback: return the OTP to the caller only.
    // It is never logged, and never returned when SMTP is configured.
    return {
      message: 'SMTP chưa được cấu hình. Sử dụng mã OTP phát triển bên dưới.',
      devOtp: otp,
    };
  }

  async resetPassword(
    email: string,
    otp: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const normalized = email.toLowerCase().trim();
    const user = await this.usersService.findByEmail(normalized);
    const invalid = new BadRequestException(
      'Mã OTP không hợp lệ hoặc đã hết hạn.',
    );
    if (user == null || !user.isActive) {
      throw invalid;
    }

    // Consume before touching MySQL. There is no cross-store transaction, so
    // the OTP is deliberately burned if hashing or the DB update fails.
    const consumed = await this.redis.consumePasswordResetOtp(normalized, otp);
    if (consumed === 'unavailable') {
      throw new ServiceUnavailableException(
        'Dịch vụ đặt lại mật khẩu tạm thời không khả dụng.',
      );
    }
    if (consumed !== 'consumed') {
      throw invalid;
    }

    const passwordHash = await bcrypt.hash(newPassword, AuthService.BCRYPT_COST);
    await this.usersService.updatePasswordHash(user.id, passwordHash);
    return { message: 'Đặt lại mật khẩu thành công.' };
  }

  private issueTokens(user: User): AuthTokens {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    return {
      accessToken: this.tokenService.signAccessToken(payload),
      refreshToken: this.tokenService.signRefreshToken(payload),
    };
  }

  private toAuthUser(user: User): AuthUser {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
