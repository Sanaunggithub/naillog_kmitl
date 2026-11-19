import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { BackupModule } from './backup/backup.module';
import { ConsentModule } from './consent/consent.module';
import { HealthModule } from './health/health.module';
import { HospitalsModule } from './hospitals/hospitals.module';
import { InvitationsModule } from './invitations/invitations.module';
import { MediaModule } from './media/media.module';
import { PatientsModule } from './patients/patients.module';
import { PhotoLogsModule } from './photo-logs/photo-logs.module';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    InvitationsModule,
    HospitalsModule,
    ConsentModule,
    PatientsModule,
    PhotoLogsModule,
    MediaModule,
    AuditModule,
    BackupModule,
  ],
})
export class AppModule {}
