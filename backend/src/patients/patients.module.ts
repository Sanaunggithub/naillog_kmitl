import { Module } from '@nestjs/common';
import { ConsentModule } from '../consent/consent.module';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';
import { TagsController } from './tags.controller';
import { TagsService } from './tags.service';
import { PatientHistoryController } from './patient-history.controller';
import { PatientHistoryService } from './patient-history.service';

@Module({
  imports: [ConsentModule],
  controllers: [PatientsController, TagsController, PatientHistoryController],
  providers: [PatientsService, TagsService, PatientHistoryService],
  exports: [PatientsService],
})
export class PatientsModule {}
