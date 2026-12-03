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
import { PatientHistoryQueryDto } from './patient-history.dto';
import { PatientHistoryService } from './patient-history.service';

@Controller('patients')
@Roles('doctor', 'hospital_staff', 'hospital_admin')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class PatientHistoryController {
  constructor(private readonly history: PatientHistoryService) {}

  @Get(':id/history')
  list(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Query() query: PatientHistoryQueryDto,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.history.list(context, patientId, query);
  }
}
