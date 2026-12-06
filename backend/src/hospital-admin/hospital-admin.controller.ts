import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Interfaces } from '../auth/decorators/interfaces.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import {
  AddHospitalRoleDto,
  ListHospitalAccessLogDto,
  ListHospitalAuditLogsDto,
  ListHospitalUsersDto,
  PublishConsentVersionDto,
  RemoveHospitalRoleDto,
  UpdateConsentTranslationsDto,
  UpdateHospitalUserDto,
} from './dto/hospital-admin.dto';
import { HospitalAdminService } from './hospital-admin.service';

@Controller('hospital-admin')
@Interfaces('hospital_admin_web')
@Roles('hospital_admin')
export class HospitalAdminController {
  constructor(private readonly hospitalAdmin: HospitalAdminService) {}

  private hospitalId(context: AuthContext): string {
    if (!context.hospitalId) throw new NotFoundException();
    return context.hospitalId;
  }

  @Get('users')
  listUsers(
    @CurrentContext() context: AuthContext,
    @Query() query: ListHospitalUsersDto,
  ) {
    return this.hospitalAdmin.listUsers(this.hospitalId(context), query);
  }

  @Get('users/:id')
  getUser(
    @CurrentContext() context: AuthContext,
    @Param('id', new ParseUUIDPipe()) userId: string,
  ) {
    return this.hospitalAdmin.getUser(this.hospitalId(context), userId);
  }

  @Patch('users/:id')
  updateUser(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) userId: string,
    @Body() input: UpdateHospitalUserDto,
  ) {
    return this.hospitalAdmin.updateUser(
      context,
      request,
      this.hospitalId(context),
      userId,
      input,
    );
  }

  @Post('users/:id/roles')
  addRole(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) userId: string,
    @Body() input: AddHospitalRoleDto,
  ) {
    return this.hospitalAdmin.addRole(
      context,
      request,
      this.hospitalId(context),
      userId,
      input.role,
    );
  }

  @Delete('users/:id/roles/:role')
  removeRole(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) userId: string,
    @Param('role') role: string,
    @Body() input: RemoveHospitalRoleDto = {},
  ) {
    return this.hospitalAdmin.removeRole(
      context,
      request,
      this.hospitalId(context),
      userId,
      role,
      input.confirm === true,
    );
  }

  @Get('consent/versions')
  listConsentVersions(@CurrentContext() context: AuthContext) {
    return this.hospitalAdmin.listConsentVersions(this.hospitalId(context));
  }

  @Get('consent/versions/:id')
  getConsentVersion(
    @CurrentContext() context: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.hospitalAdmin.getConsentVersion(this.hospitalId(context), id);
  }

  @Post('consent/versions')
  createConsentVersion(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
  ) {
    return this.hospitalAdmin.createConsentVersion(
      context,
      request,
      this.hospitalId(context),
    );
  }

  @Patch('consent/versions/:id')
  updateConsentTranslations(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: UpdateConsentTranslationsDto,
  ) {
    return this.hospitalAdmin.updateConsentTranslations(
      context,
      request,
      this.hospitalId(context),
      id,
      input,
    );
  }

  @Get('consent/versions/:id/preview')
  previewConsentVersion(
    @CurrentContext() context: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.hospitalAdmin.getConsentVersion(this.hospitalId(context), id);
  }

  @Post('consent/versions/:id/publish')
  publishConsentVersion(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: PublishConsentVersionDto,
  ) {
    return this.hospitalAdmin.publishConsentVersion(
      context,
      request,
      this.hospitalId(context),
      id,
      input,
    );
  }

  @Get('consent/versions/:id/outdated-patients')
  getOutdatedPatients(
    @CurrentContext() context: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.hospitalAdmin.getOutdatedPatients(this.hospitalId(context), id);
  }

  @Get('hospital')
  getHospital(@CurrentContext() context: AuthContext) {
    return this.hospitalAdmin.getHospital(this.hospitalId(context));
  }

  @Get('audit-logs')
  listAuditLogs(
    @CurrentContext() context: AuthContext,
    @Query() query: ListHospitalAuditLogsDto,
  ) {
    return this.hospitalAdmin.listAuditLogs(this.hospitalId(context), query);
  }

  @Get('audit-logs/export')
  exportAuditLogs(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Query() query: ListHospitalAuditLogsDto,
  ) {
    return this.hospitalAdmin.exportAuditLogs(
      context,
      request,
      this.hospitalId(context),
      query,
    );
  }

  @Get('access-log')
  listAccessLog(
    @CurrentContext() context: AuthContext,
    @Query() query: ListHospitalAccessLogDto,
  ) {
    return this.hospitalAdmin.listAccessLog(this.hospitalId(context), query);
  }
}
