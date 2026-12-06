import { Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUserPayload } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { MarkNotificationsReadQueryDto } from './dto/mark-notifications-read-query.dto.js';
import { NotificationsService } from './notifications.service.js';

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUserPayload) {
    return this.notifications.list(user.userId, user.role);
  }

  @Patch('read-all')
  readAll(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: MarkNotificationsReadQueryDto,
  ) {
    return this.notifications.markAllRead(
      user.userId,
      user.role,
      query.scope ?? 'ALL',
    );
  }

  @Patch(':id/read')
  read(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.notifications.markRead(user.userId, user.role, id);
  }
}
