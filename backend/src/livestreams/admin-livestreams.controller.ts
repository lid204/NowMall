import { Body, Controller, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateLivestreamDto } from './dto/create-livestream.dto.js';
import { LivestreamsService } from './livestreams.service.js';

/** Phase 9 — SUPER (platform-wide) livestream management (ADMIN). */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/livestreams')
export class AdminLivestreamsController {
  constructor(private readonly livestreams: LivestreamsService) {}

  @Post('super')
  createSuper(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateLivestreamDto) {
    return this.livestreams.createSuperLivestream(user.userId, dto);
  }

  @Patch(':id/start')
  start(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.livestreams.startLivestream(id, user.userId);
  }

  @Patch(':id/end')
  end(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.livestreams.endLivestream(id, user.userId);
  }
}
