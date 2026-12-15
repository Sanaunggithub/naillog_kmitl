import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { AuditModule } from './audit/audit.module';
import { AccountModule } from './account/account.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { BackupModule } from './backup/backup.module';
import { CalendarModule } from './calendar/calendar.module';
import { ConsentModule } from './consent/consent.module';
import { HealthModule } from './health/health.module';
import { HospitalsModule } from './hospitals/hospitals.module';
import { InvitationsModule } from './invitations/invitations.module';
import { MediaModule } from './media/media.module';
import { PatientsModule } from './patients/patients.module';
import { PhotoLogsModule } from './photo-logs/photo-logs.module';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { SystemAdminModule } from './system-admin/system-admin.module';
import { HospitalAdminModule } from './hospital-admin/hospital-admin.module';
import { SearchModule } from './search/search.module';
import { validateEnvironment } from './config/validate-environment';
import { NotificationsModule } from './notifications/notifications.module';
import { PhotoExportsModule } from './photo-exports/photo-exports.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    EventEmitterModule.forRoot(),
    PrismaModule,
    HealthModule,
    AuthModule,
    AccountModule,
    UsersModule,
    InvitationsModule,
    HospitalsModule,
    ConsentModule,
    PatientsModule,
    PhotoLogsModule,
    MediaModule,
    AuditModule,
    BackupModule,
    CalendarModule,
    SystemAdminModule,
    HospitalAdminModule,
    SearchModule,
    NotificationsModule,
    PhotoExportsModule,
  ],
  providers: [
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: RolesGuard },
  ],
})
export class AppModule {}
