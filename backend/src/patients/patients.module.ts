import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ConsentModule } from '../consent/consent.module';
import { MediaModule } from '../media/media.module';
import { PatientsController } from './patients.controller';
import { PatientProfileService } from './patient-profile.service';
import { PatientsService } from './patients.service';
import { TagsController } from './tags.controller';
import { TagsService } from './tags.service';
import { PatientHistoryController } from './patient-history.controller';
import { PatientHistoryService } from './patient-history.service';
import { PatientReportsService } from './patient-reports.service';
import { DiagnosisSuggestionsController } from './diagnosis-suggestions.controller';

@Module({
  imports: [AuditModule, ConsentModule, MediaModule],
  controllers: [
    PatientsController,
    TagsController,
    PatientHistoryController,
    DiagnosisSuggestionsController,
  ],
  providers: [
    PatientProfileService,
    PatientsService,
    TagsService,
    PatientHistoryService,
    PatientReportsService,
  ],
  exports: [PatientsService],
})
export class PatientsModule {}
