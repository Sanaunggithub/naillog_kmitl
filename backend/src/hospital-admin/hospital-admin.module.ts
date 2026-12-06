import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { HospitalAdminController } from './hospital-admin.controller';
import { HospitalAdminService } from './hospital-admin.service';

@Module({
  imports: [NotificationsModule],
  controllers: [HospitalAdminController],
  providers: [HospitalAdminService],
})
export class HospitalAdminModule {}
