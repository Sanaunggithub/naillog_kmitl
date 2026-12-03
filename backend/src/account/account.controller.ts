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

@Controller('me')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('account')
  getAccount(@CurrentContext() context: AuthContext) {
    return this.account.getAccount(context);
  }

  @Patch('account')
  updateAccount(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Body() input: UpdateAccountDto,
  ) {
    return this.account.updateAccount(context, request, input);
  }

  @Post('hospitals/:hospitalId/email-change')
  requestEmailChange(
    @CurrentContext() context: AuthContext,
    @Param('hospitalId', new ParseUUIDPipe()) hospitalId: string,
    @Body() input: EmailChangeDto,
  ) {
    return this.account.requestEmailChange(context, hospitalId, input.newEmail);
  }

  @Public()
  @Post('email-change/confirm')
  confirmEmailChange(
    @Req() request: Request,
    @Body() input: ConfirmEmailChangeDto,
  ) {
    return this.account.confirmEmailChange(request, input.token);
  }

  @Get('preferences')
  getPreferences(
    @CurrentContext() context: AuthContext,
    @Query() query: HospitalPreferenceQueryDto,
  ) {
    return this.account.getPreferences(context, query.hospitalId);
  }

  @Put('preferences')
  updatePreferences(
    @CurrentContext() context: AuthContext,
    @Query() query: HospitalPreferenceQueryDto,
    @Body() input: UpdatePreferencesDto,
  ) {
    return this.account.updatePreferences(context, query.hospitalId, input);
  }
}
