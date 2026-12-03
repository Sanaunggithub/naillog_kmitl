import { Module } from '@nestjs/common';
import { ConsentModule } from '../consent/consent.module';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';
import { TagsController } from './tags.controller';
import { TagsService } from './tags.service';

@Module({
  imports: [ConsentModule],
  controllers: [PatientsController, TagsController],
  providers: [PatientsService, TagsService],
  exports: [PatientsService],
})
export class PatientsModule {}
