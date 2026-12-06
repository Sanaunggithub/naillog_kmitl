import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ConsentModule } from '../consent/consent.module';
import { MediaModule } from '../media/media.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PhotoLogsController } from './photo-logs.controller';
import { PhotoLogsService } from './photo-logs.service';

@Module({
  imports: [AuditModule, ConsentModule, MediaModule, NotificationsModule],
  controllers: [PhotoLogsController],
  providers: [PhotoLogsService],
})
export class PhotoLogsModule {}
