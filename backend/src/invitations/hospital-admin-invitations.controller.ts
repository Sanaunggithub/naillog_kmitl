import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Interfaces } from '../auth/decorators/interfaces.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { CreateHospitalInvitationDto } from './dto/create-hospital-invitation.dto';
import { ListInvitationsDto } from './dto/list-invitations.dto';
import { InvitationsService } from './invitations.service';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import {
  InvitationCreatedResponse,
  InvitationListResponse,
  InvitationResentResponse,
  InvitationRevokedResponse,
} from './invitations.docs';

@ApiTags('Hospital admin invitations')
@Controller('hospital-admin/invitations')
@Interfaces('hospital_admin_web')
@Roles('hospital_admin')
export class HospitalAdminInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post()
  @ApiOperation({
    summary: 'Invite a user to the current hospital',
    description: 'The current hospital is used; hospitalId must not be sent.',
  })
  @ApiBody({ type: CreateHospitalInvitationDto })
  @ApiResponse({ status: 201, type: InvitationCreatedResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description:
      'Codes: INVALID_INVITATION_ROLES, ALREADY_HAS_ROLES, ALREADY_MEMBER.',
  })
  create(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Body(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    input: CreateHospitalInvitationDto,
  ) {
    if (input.hospitalId !== undefined) {
      throw new BadRequestException(
        'Hospital is determined by the current context',
      );
    }
    return this.invitations.createHospitalInvitation(context, request, input);
  }

  @Get()
  @ApiOperation({ summary: 'List current-hospital invitations' })
  @ApiQuery({
    name: 'cursor',
    required: false,
    type: String,
    format: 'uuid',
    example: '<uuid>',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @ApiResponse({ status: 200, type: InvitationListResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  list(
    @CurrentContext() context: AuthContext,
    @Query() query: ListInvitationsDto,
  ) {
    return this.invitations.list(context, query, context.hospitalId);
  }

  @Post(':id/resend')
  @ApiOperation({ summary: 'Resend a pending hospital invitation' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: InvitationResentResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: INVITATION_NOT_PENDING.',
  })
  resend(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.invitations.resend(context, request, id, context.hospitalId);
  }

  @Post(':id/revoke')
  @ApiOperation({ summary: 'Revoke a pending hospital invitation' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: InvitationRevokedResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: INVITATION_NOT_PENDING.',
  })
  revoke(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.invitations.revoke(context, request, id, context.hospitalId);
  }
}
