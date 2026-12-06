import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import type { AuthContext } from '../auth/auth.types';
import { NotificationsService } from './notifications.service';

@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentContext() context: AuthContext,
    @Query() query: Record<string, string>,
  ) {
    return this.notifications.list(context.userId, query);
  }

  @Get('unread-count')
  unreadCount(@CurrentContext() context: AuthContext) {
    return this.notifications.unreadCount(context.userId);
  }

  @Post('read-all')
  readAll(@CurrentContext() context: AuthContext) {
    return this.notifications.readAll(context.userId);
  }

  @Post(':id/read')
  markRead(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.markRead(context.userId, id);
  }
}
