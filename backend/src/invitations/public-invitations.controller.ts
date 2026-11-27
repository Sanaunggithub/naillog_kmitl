import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { Public } from '../auth/decorators/public.decorator';
import type { Request } from 'express';
import { Req } from '@nestjs/common';
import { AcceptExistingInvitationDto } from './dto/accept-existing-invitation.dto';
import { AcceptNewInvitationDto } from './dto/accept-new-invitation.dto';
import { InvitationsService } from './invitations.service';

class InvitationPreviewQuery {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  token!: string;
}

@Controller('invitations')
@Public()
export class PublicInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get('preview')
  preview(@Query() query: InvitationPreviewQuery) {
    return this.invitations.preview(query.token);
  }

  @Post('accept-new')
  acceptNew(@Body() input: AcceptNewInvitationDto, @Req() request: Request) {
    return this.invitations.acceptNew(input, request);
  }

  @Post('accept-existing')
  acceptExisting(
    @Body() input: AcceptExistingInvitationDto,
    @Req() request: Request,
  ) {
    return this.invitations.acceptExisting(input, request);
  }
}
