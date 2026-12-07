import {
  Controller,
  Get,
  ForbiddenException,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { ConsentService } from './consent.service';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import { CurrentConsentStatementResponse } from './consent.docs';

@ApiTags('Consent')
@Controller('consent')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class ConsentController {
  constructor(private readonly consent: ConsentService) {}

  @Get('current')
  @ApiOperation({ summary: 'Get the current published consent statement' })
  @ApiResponse({ status: 200, type: CurrentConsentStatementResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: CONSENT_NOT_PUBLISHED.',
  })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  getCurrent(@CurrentContext() context: AuthContext) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.consent.getCurrent(context.hospitalId);
  }
}
