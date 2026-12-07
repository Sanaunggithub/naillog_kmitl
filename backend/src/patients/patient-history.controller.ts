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
import {
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import { PatientHistoryResponse } from './patient-history.docs';

@ApiTags('Patient history')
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
  @ApiOperation({
    summary: 'List patient change history',
    description:
      'Returns hospital-scoped audit changes, excluding view events. Sensitive fields are redacted.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiQuery({
    name: 'cursor',
    required: false,
    type: String,
    example: '123',
    description: 'Positive numeric audit entry ID.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @ApiResponse({ status: 200, type: PatientHistoryResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  list(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Query() query: PatientHistoryQueryDto,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.history.list(context, patientId, query);
  }
}
