import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PatientSearchController } from './patient-search.controller';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  imports: [PrismaModule],
  controllers: [SearchController, PatientSearchController],
  providers: [SearchService],
})
export class SearchModule {}
