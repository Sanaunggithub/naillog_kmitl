import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Public } from '../auth/decorators/public.decorator';
import type { AuthContext } from '../auth/auth.types';
import {
  ConfirmEmailChangeDto,
  EmailChangeDto,
  HospitalPreferenceQueryDto,
  UpdateAccountDto,
  UpdatePreferencesDto,
} from './dto/account.dto';
import { AccountService } from './account.service';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  AccountResponse,
  EmailChangeConfirmedResponse,
  EmailChangeRequestedResponse,
  PreferencesResponse,
} from './account.docs';

@ApiTags('Account')
@Controller('me')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('account')
  @ApiOperation({ summary: 'Get my account' })
  @ApiResponse({ status: 200, type: AccountResponse })
  getAccount(@CurrentContext() context: AuthContext) {
    return this.account.getAccount(context);
  }

  @Get('upload-activity')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  @ApiOperation({ summary: "Get today's photo upload activity" })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 403 })
  getUploadActivity(@CurrentContext() context: AuthContext) {
    return this.account.getUploadActivity(context);
  }

  @Patch('account')
  @ApiOperation({ summary: 'Update my account' })
  @ApiResponse({ status: 200, type: AccountResponse })
  updateAccount(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Body() input: UpdateAccountDto,
  ) {
    return this.account.updateAccount(context, request, input);
  }

  @Post('hospitals/:hospitalId/email-change')
  @ApiOperation({ summary: 'Request a hospital email change' })
  @ApiResponse({ status: 201, type: EmailChangeRequestedResponse })
  requestEmailChange(
    @CurrentContext() context: AuthContext,
    @Param('hospitalId', new ParseUUIDPipe()) hospitalId: string,
    @Body() input: EmailChangeDto,
  ) {
    return this.account.requestEmailChange(context, hospitalId, input.newEmail);
  }

  @Public()
  @Post('email-change/confirm')
  @ApiOperation({ summary: 'Confirm a hospital email change' })
  @ApiResponse({ status: 201, type: EmailChangeConfirmedResponse })
  confirmEmailChange(
    @Req() request: Request,
    @Body() input: ConfirmEmailChangeDto,
  ) {
    return this.account.confirmEmailChange(request, input.token);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get hospital preferences' })
  @ApiResponse({ status: 200, type: PreferencesResponse })
  getPreferences(
    @CurrentContext() context: AuthContext,
    @Query() query: HospitalPreferenceQueryDto,
  ) {
    return this.account.getPreferences(context, query.hospitalId);
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Update hospital preferences' })
  @ApiResponse({ status: 200, type: PreferencesResponse })
  updatePreferences(
    @CurrentContext() context: AuthContext,
    @Query() query: HospitalPreferenceQueryDto,
    @Body() input: UpdatePreferencesDto,
  ) {
    return this.account.updatePreferences(context, query.hospitalId, input);
  }
}
