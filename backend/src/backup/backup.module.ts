import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { BackupController } from './backup.controller';
import { BackupRunnerService } from './backup-runner.service';
import { BACKUP_RUNNER } from './backup-runner';
import { BackupService } from './backup.service';
import { EmailModule } from '../email/email.module';
import { BackupRetentionService } from './backup-retention.service';

@Module({
  imports: [ScheduleModule.forRoot(), EmailModule],
  controllers: [BackupController],
  providers: [
    BackupService,
    BackupRetentionService,
    BackupRunnerService,
    { provide: BACKUP_RUNNER, useExisting: BackupRunnerService },
  ],
  exports: [BackupService],
})
export class BackupModule {}
