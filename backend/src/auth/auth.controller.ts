import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import type { AuthContext } from './auth.types';
import { CurrentContext } from './decorators/current-context.decorator';
import { Interfaces } from './decorators/interfaces.decorator';
import { Public } from './decorators/public.decorator';
import {
  ChangePasswordDto,
  LoginDto,
  SelectHospitalDto,
  SystemAdminLoginDto,
} from './dto/login.dto';
import {
  AdminHandoffExchangeDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/password-reset.dto';
import { SwitchContextDto } from './dto/switch-context.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  forgotPassword(@Body() body: ForgotPasswordDto, @Req() request: Request) {
    return this.auth.forgotPassword(body?.identifier, request);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() body: ResetPasswordDto, @Req() request: Request) {
    return this.auth.resetPassword(body?.token, body?.newPassword, request);
  }

  @Post('app/admin-handoff')
  @Interfaces('app')
  @HttpCode(HttpStatus.OK)
  createAdminHandoff(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
  ) {
    return this.auth.createAdminHandoff(context, request);
  }

  @Public()
  @Post('hospital-admin/handoff-exchange')
  @HttpCode(HttpStatus.OK)
  exchangeAdminHandoff(
    @Body() body: AdminHandoffExchangeDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.exchangeAdminHandoff(body?.code, request, response);
  }

  @Public()
  @Post('system-admin/login')
  @HttpCode(HttpStatus.OK)
  systemAdminLogin(
    @Body() body: SystemAdminLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.login('system_admin_web', body, request, response);
  }

  @Public()
  @Post('hospital-admin/login')
  @HttpCode(HttpStatus.OK)
  hospitalAdminLogin(
    @Body() body: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.login('hospital_admin_web', body, request, response);
  }

  @Public()
  @Post('app/login')
  @HttpCode(HttpStatus.OK)
  appLogin(
    @Body() body: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.login('app', body, request, response);
  }

  @Public()
  @Post('select-hospital')
  @HttpCode(HttpStatus.OK)
  selectHospital(
    @Body() body: SelectHospitalDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.selectHospital(
      body.loginTicket,
      body.hospitalId,
      request,
      response,
    );
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ success: true }> {
    await this.auth.refresh(request, response);
    return { success: true };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.logout(context, request, response);
  }

  @Get('me')
  me(@CurrentContext() context: AuthContext) {
    return this.auth.getMe(context);
  }

  @Post('switch-context')
  @HttpCode(HttpStatus.OK)
  switchContext(
    @CurrentContext() context: AuthContext,
    @Body() body: SwitchContextDto,
    @Req() request: Request,
  ) {
    return this.auth.switchContext(context, body, request);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  changePassword(
    @CurrentContext() context: AuthContext,
    @Body() body: ChangePasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.changePassword(
      context,
      body.currentPassword,
      body.newPassword,
      request,
      response,
    );
  }
}
