import {
  Controller,
  Get,
  Query,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { ErrorResponse } from '../openapi/responses.docs';
import { DiagnosisSuggestionsQueryDto } from './dto/diagnosis-suggestions-query.dto';
import { PatientProfileService } from './patient-profile.service';

@ApiTags('Diagnosis suggestions')
@Controller('diagnosis-suggestions')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class DiagnosisSuggestionsController {
  constructor(private readonly profile: PatientProfileService) {}

  @Get()
  @ApiOperation({
    summary: 'List common diagnosis labels at the current hospital',
  })
  @ApiQuery({
    name: 'limit',
    required: true,
    type: Number,
    minimum: 1,
    maximum: 20,
  })
  @ApiResponse({
    status: 200,
    schema: { type: 'array', items: { type: 'string' } },
  })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  list(
    @CurrentContext() context: AuthContext,
    @Query() query: DiagnosisSuggestionsQueryDto,
  ) {
    return this.profile.diagnosisSuggestions(context, query.limit);
  }
}
