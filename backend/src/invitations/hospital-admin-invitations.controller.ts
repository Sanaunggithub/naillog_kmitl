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

@Controller('hospital-admin/invitations')
@Interfaces('hospital_admin_web')
@Roles('hospital_admin')
export class HospitalAdminInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post()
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
  list(
    @CurrentContext() context: AuthContext,
    @Query() query: ListInvitationsDto,
  ) {
    return this.invitations.list(context, query, context.hospitalId);
  }

  @Post(':id/resend')
  resend(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.invitations.resend(context, request, id, context.hospitalId);
  }

  @Post(':id/revoke')
  revoke(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.invitations.revoke(context, request, id, context.hospitalId);
  }
}
