import { Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { NotificationsService } from './notifications.service.js';

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUserPayload) {
    return this.notifications.list(user.userId);
  }

  @Patch('read-all')
  readAll(@CurrentUser() user: AuthUserPayload) {
    return this.notifications.markAllRead(user.userId);
  }

  @Patch(':id/read')
  read(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.notifications.markRead(user.userId, id);
  }
}
