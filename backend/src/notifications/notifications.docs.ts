import { ApiProperty } from '@nestjs/swagger';

class NotificationResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: 'role_added' })
  type: string;

  @ApiProperty({ example: 'Role added' })
  title: string;

  @ApiProperty({ example: 'Your hospital role was updated.' })
  body: string;

  @ApiProperty({ type: 'object', additionalProperties: true })
  payload: Record<string, unknown>;

  @ApiProperty({ type: String, nullable: true })
  hospitalName: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  readAt: Date | null;
}

export class NotificationsPageResponse {
  @ApiProperty({ type: [NotificationResponse] })
  items: NotificationResponse[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor: string | null;
}

export class NotificationCountResponse {
  @ApiProperty({ example: 2 })
  count: number;
}

export class NotificationsUpdatedResponse {
  @ApiProperty({ example: 2 })
  updatedCount: number;
}

export class NotificationReadResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  readAt: Date;
}
