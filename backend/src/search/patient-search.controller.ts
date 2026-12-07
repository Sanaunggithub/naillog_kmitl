import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { PatientSearchDto } from './search.dto';
import { SearchService } from './search.service';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PatientSearchResponse } from './search.docs';

@ApiTags('Search')
@Controller('patients')
@Roles('doctor', 'hospital_staff', 'hospital_admin')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class PatientSearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get(':id/search')
  @ApiOperation({ summary: 'Search a patient’s logs and notes' })
  @ApiResponse({ status: 200, type: PatientSearchResponse })
  search(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Query() query: PatientSearchDto,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.searchService.searchPatient(context, patientId, query);
  }
}
