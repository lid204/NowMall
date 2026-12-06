import { IsIn, IsOptional } from 'class-validator';
import type { NotificationScope } from '../notifications.service.js';

export class MarkNotificationsReadQueryDto {
  @IsOptional()
  @IsIn(['ALL', 'ORDER', 'PROMO'])
  scope?: NotificationScope;
}
