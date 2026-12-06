import {
  Body,
  Controller,
  Delete,
  Get,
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
  AssignHospitalAdminDto,
  AssignSystemAdminDto,
  CreateHospitalDto,
  DeleteHospitalDto,
  ListAuditLogsDto,
  ListHospitalsDto,
  ListUsersDto,
  UpdateHospitalDto,
} from './dto/system-admin.dto';
import { SystemAdminService } from './system-admin.service';

@Controller('system-admin')
@Interfaces('system_admin_web')
@Roles('system_admin')
export class SystemAdminController {
  constructor(private readonly systemAdmin: SystemAdminService) {}

  @Post('hospitals')
  createHospital(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Body() input: CreateHospitalDto,
  ) {
    return this.systemAdmin.createHospital(context, request, input);
  }

  @Get('hospitals')
  listHospitals(@Query() query: ListHospitalsDto) {
    return this.systemAdmin.listHospitals(query);
  }

  @Get('hospitals/:id')
  getHospital(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.systemAdmin.getHospital(id);
  }

  @Patch('hospitals/:id')
  updateHospital(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: UpdateHospitalDto,
  ) {
    return this.systemAdmin.updateHospital(context, request, id, input);
  }

  @Delete('hospitals/:id')
  deleteHospital(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: DeleteHospitalDto = {},
  ) {
    return this.systemAdmin.deleteHospital(context, request, id, input.reason);
  }

  @Post('hospitals/:id/restore')
  restoreHospital(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.systemAdmin.restoreHospital(context, request, id);
  }

  @Get('users')
  listUsers(@Query() query: ListUsersDto) {
    return this.systemAdmin.listUsers(query);
  }

  @Get('users/:id')
  getUser(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.systemAdmin.getUser(id);
  }

  @Post('users/:id/system-admin')
  assignSystemAdmin(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: AssignSystemAdminDto,
  ) {
    return this.systemAdmin.assignSystemAdmin(context, request, id, input);
  }

  @Delete('users/:id/system-admin')
  removeSystemAdmin(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.systemAdmin.removeSystemAdmin(context, request, id);
  }

  @Post('users/:id/hospitals/:hospitalId/hospital-admin')
  assignHospitalAdmin(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('hospitalId', new ParseUUIDPipe()) hospitalId: string,
    @Body() input: AssignHospitalAdminDto,
  ) {
    return this.systemAdmin.assignHospitalAdmin(
      context,
      request,
      id,
      hospitalId,
      input,
    );
  }

  @Delete('users/:id/hospitals/:hospitalId/hospital-admin')
  removeHospitalAdmin(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('hospitalId', new ParseUUIDPipe()) hospitalId: string,
  ) {
    return this.systemAdmin.removeHospitalAdmin(
      context,
      request,
      id,
      hospitalId,
    );
  }

  @Post('users/:id/disable')
  disableUser(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.systemAdmin.disableUser(context, request, id);
  }

  @Post('users/:id/enable')
  enableUser(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.systemAdmin.enableUser(context, request, id);
  }

  @Get('audit-logs')
  listAuditLogs(@Query() query: ListAuditLogsDto) {
    return this.systemAdmin.listAuditLogs(query);
  }

  @Get('audit-logs/export')
  exportAuditLogs(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Query() query: ListAuditLogsDto,
  ) {
    return this.systemAdmin.exportAuditLogs(context, request, query);
  }
}
