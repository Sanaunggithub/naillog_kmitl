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

@Controller('system-admin/invitations')
@Interfaces('system_admin_web')
@Roles('system_admin')
export class SystemAdminInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post()
  create(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Body() input: CreateSystemInvitationDto,
  ) {
    return this.invitations.createSystemInvitation(context, request, input);
  }

  @Get()
  list(
    @CurrentContext() context: AuthContext,
    @Query() query: ListInvitationsDto,
  ) {
    return this.invitations.list(context, query, null);
  }

  @Post(':id/resend')
  resend(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.invitations.resend(context, request, id, null);
  }

  @Post(':id/revoke')
  revoke(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.invitations.revoke(context, request, id, null);
  }
}
