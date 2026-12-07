import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Interfaces } from '../auth/decorators/interfaces.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { CreateSystemInvitationDto } from './dto/create-system-invitation.dto';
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

@ApiTags('System admin invitations')
@Controller('system-admin/invitations')
@Interfaces('system_admin_web')
@Roles('system_admin')
export class SystemAdminInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a system or hospital administrator invitation',
    description:
      'One role is allowed. hospitalId is required for hospital_admin and forbidden for system_admin.',
  })
  @ApiBody({ type: CreateSystemInvitationDto })
  @ApiResponse({ status: 201, type: InvitationCreatedResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description:
      'Codes: INVALID_INVITATION_SCOPE, ALREADY_HAS_ROLES, ALREADY_MEMBER.',
  })
  create(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Body() input: CreateSystemInvitationDto,
  ) {
    return this.invitations.createSystemInvitation(context, request, input);
  }

  @Get()
  @ApiOperation({ summary: 'List invitations' })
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
  list(
    @CurrentContext() context: AuthContext,
    @Query() query: ListInvitationsDto,
  ) {
    return this.invitations.list(context, query, null);
  }

  @Post(':id/resend')
  @ApiOperation({ summary: 'Resend a pending invitation' })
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
    return this.invitations.resend(context, request, id, null);
  }

  @Post(':id/revoke')
  @ApiOperation({ summary: 'Revoke a pending invitation' })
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
    return this.invitations.revoke(context, request, id, null);
  }
}
