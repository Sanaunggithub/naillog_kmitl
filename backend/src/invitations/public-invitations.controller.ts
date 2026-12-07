import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { Public } from '../auth/decorators/public.decorator';
import type { Request } from 'express';
import { Req } from '@nestjs/common';
import { AcceptExistingInvitationDto } from './dto/accept-existing-invitation.dto';
import { AcceptNewInvitationDto } from './dto/accept-new-invitation.dto';
import { InvitationsService } from './invitations.service';
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import {
  InvitationAcceptedResponse,
  InvitationPreviewResponse,
} from './invitations.docs';

class InvitationPreviewQuery {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  token!: string;
}

@ApiTags('Public invitations')
@Controller('invitations')
@Public()
export class PublicInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get('preview')
  @ApiOperation({
    summary: 'Preview an invitation',
    description:
      'Public route; the suggested flow depends on whether the invited email belongs to an active account.',
  })
  @ApiQuery({
    name: 'token',
    required: true,
    type: String,
    minLength: 1,
    maxLength: 128,
    example: '<invitation-token>',
  })
  @ApiResponse({ status: 200, type: InvitationPreviewResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 410,
    type: ErrorResponse,
    description:
      'Codes: INVITATION_USED, INVITATION_EXPIRED, INVITATION_REVOKED.',
  })
  preview(@Query() query: InvitationPreviewQuery) {
    return this.invitations.preview(query.token);
  }

  @Post('accept-new')
  @ApiOperation({
    summary: 'Accept an invitation as a new user',
    description:
      'Public route. First and last names, password, terms acceptance and version are required. Title is only for doctors; gender is available for doctors and staff; identity document type and number must be provided together and are allowed for hospital administrators or staff; medical license is only for doctors. Password must contain letters and numbers. If email is omitted the invited email is used.',
  })
  @ApiBody({
    type: AcceptNewInvitationDto,
    examples: {
      doctor: {
        summary: 'Doctor invitation',
        value: {
          token: '<invitation-token>',
          personalInfo: {
            firstName: '<first name>',
            lastName: '<last name>',
            title: '<title>',
            medicalLicenseNumber: '<license>',
          },
          password: '<password>',
          acceptTerms: true,
          termsVersion: '<terms-version>',
        },
      },
    },
  })
  @ApiResponse({ status: 201, type: InvitationAcceptedResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description:
      'Codes: WRONG_FLOW, DUPLICATE_IDENTIFIER, INVALID_INVITATION_SCOPE.',
  })
  @ApiResponse({
    status: 410,
    type: ErrorResponse,
    description:
      'Codes: INVITATION_USED, INVITATION_EXPIRED, INVITATION_REVOKED.',
  })
  acceptNew(@Body() input: AcceptNewInvitationDto, @Req() request: Request) {
    return this.invitations.acceptNew(input, request);
  }

  @Post('accept-existing')
  @ApiOperation({
    summary: 'Accept an invitation with an existing account',
    description:
      'Public route. Authenticate with an identifier and password; the account must own the invited email. emailForHospital is required by validation, including for system-admin invitations.',
  })
  @ApiBody({
    type: AcceptExistingInvitationDto,
    examples: {
      existing: {
        value: {
          token: '<invitation-token>',
          identifier: '<identifier>',
          password: '<password>',
          emailForHospital: '<email>',
        },
      },
    },
  })
  @ApiResponse({ status: 201, type: InvitationAcceptedResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description:
      'Codes: WRONG_FLOW, DUPLICATE_IDENTIFIER, INVALID_INVITATION_SCOPE.',
  })
  @ApiResponse({
    status: 410,
    type: ErrorResponse,
    description:
      'Codes: INVITATION_USED, INVITATION_EXPIRED, INVITATION_REVOKED.',
  })
  acceptExisting(
    @Body() input: AcceptExistingInvitationDto,
    @Req() request: Request,
  ) {
    return this.invitations.acceptExisting(input, request);
  }
}
