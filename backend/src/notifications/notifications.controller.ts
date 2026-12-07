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
import {
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import {
  NotificationCountResponse,
  NotificationReadResponse,
  NotificationsPageResponse,
  NotificationsUpdatedResponse,
} from './notifications.docs';

@ApiTags('Notifications')
@ApiResponse({ status: 401, type: ErrorResponse })
@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List my notifications' })
  @ApiQuery({
    name: 'cursor',
    required: false,
    format: 'uuid',
    example: '<uuid>',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @ApiQuery({ name: 'unread', required: false, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, type: NotificationsPageResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  list(
    @CurrentContext() context: AuthContext,
    @Query() query: Record<string, string>,
  ) {
    return this.notifications.list(context.userId, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Count my unread notifications' })
  @ApiResponse({ status: 200, type: NotificationCountResponse })
  unreadCount(@CurrentContext() context: AuthContext) {
    return this.notifications.unreadCount(context.userId);
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark all my notifications as read' })
  @ApiResponse({ status: 201, type: NotificationsUpdatedResponse })
  readAll(@CurrentContext() context: AuthContext) {
    return this.notifications.readAll(context.userId);
  }

  @Post(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: NotificationReadResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  markRead(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.markRead(context.userId, id);
  }
}
