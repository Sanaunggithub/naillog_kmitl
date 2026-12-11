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
import {
  ApiBody,
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import { SystemAdminAuditListResponse } from '../audit/admin-audit.docs';
import {
  DeletedHospitalResponse,
  HospitalAdminRoleRemovalResponse,
  HospitalAdminRoleResponse,
  SystemAdminRoleResponse,
  SystemHospitalListResponse,
  SystemHospitalResponse,
  SystemUserListResponse,
  SystemUserResponse,
  SystemUserStatusResponse,
} from './system-admin.docs';

@ApiTags('System administration')
@Controller('system-admin')
@Interfaces('system_admin_web')
@Roles('system_admin')
export class SystemAdminController {
  constructor(private readonly systemAdmin: SystemAdminService) {}

  @Post('hospitals')
  @ApiOperation({ summary: 'Create a hospital' })
  @ApiBody({ type: CreateHospitalDto })
  @ApiResponse({ status: 201, type: SystemHospitalResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: HOSPITAL_NAME_IN_USE.',
  })
  createHospital(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Body() input: CreateHospitalDto,
  ) {
    return this.systemAdmin.createHospital(context, request, input);
  }

  @Get('hospitals')
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @ApiOperation({ summary: 'List hospitals' })
  @ApiResponse({ status: 200, type: SystemHospitalListResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  listHospitals(@Query() query: ListHospitalsDto) {
    return this.systemAdmin.listHospitals(query);
  }

  @Get('hospitals/:id')
  @ApiOperation({ summary: 'Get a hospital' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: SystemHospitalResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  getHospital(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.systemAdmin.getHospital(id);
  }

  @Patch('hospitals/:id')
  @ApiOperation({ summary: 'Update a hospital' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: UpdateHospitalDto })
  @ApiResponse({ status: 200, type: SystemHospitalResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: HOSPITAL_NAME_IN_USE.',
  })
  updateHospital(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: UpdateHospitalDto,
  ) {
    return this.systemAdmin.updateHospital(context, request, id, input);
  }

  @Delete('hospitals/:id')
  @ApiOperation({ summary: 'Soft-delete a hospital' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: DeleteHospitalDto, required: false })
  @ApiResponse({ status: 200, type: DeletedHospitalResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  deleteHospital(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: DeleteHospitalDto = {},
  ) {
    return this.systemAdmin.deleteHospital(context, request, id, input.reason);
  }

  @Post('hospitals/:id/restore')
  @ApiOperation({ summary: 'Restore a hospital' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: SystemHospitalResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: HOSPITAL_NAME_IN_USE.',
  })
  restoreHospital(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.systemAdmin.restoreHospital(context, request, id);
  }

  @Get('users')
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @ApiOperation({ summary: 'List platform users' })
  @ApiResponse({ status: 200, type: SystemUserListResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  listUsers(@Query() query: ListUsersDto) {
    return this.systemAdmin.listUsers(query);
  }

  @Get('users/:id')
  @ApiOperation({ summary: 'Get a platform user' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: SystemUserResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  getUser(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.systemAdmin.getUser(id);
  }

  @Post('users/:id/system-admin')
  @ApiOperation({ summary: 'Grant system administrator role' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: AssignSystemAdminDto })
  @ApiResponse({ status: 201, type: SystemAdminRoleResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: ALREADY_ASSIGNED.',
  })
  assignSystemAdmin(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: AssignSystemAdminDto,
  ) {
    return this.systemAdmin.assignSystemAdmin(context, request, id, input);
  }

  @Delete('users/:id/system-admin')
  @ApiOperation({ summary: 'Remove system administrator role' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: SystemAdminRoleResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: LAST_SYSTEM_ADMIN.',
  })
  removeSystemAdmin(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.systemAdmin.removeSystemAdmin(context, request, id);
  }

  @Post('users/:id/hospitals/:hospitalId/hospital-admin')
  @ApiOperation({ summary: 'Grant hospital administrator role' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiParam({ name: 'hospitalId', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: AssignHospitalAdminDto })
  @ApiResponse({ status: 201, type: HospitalAdminRoleResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: IDENTIFIER_IN_USE.',
  })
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
  @ApiOperation({ summary: 'Remove hospital administrator role' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiParam({ name: 'hospitalId', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: HospitalAdminRoleRemovalResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: LAST_HOSPITAL_ADMIN.',
  })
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
  @ApiOperation({ summary: 'Disable a user' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: SystemUserStatusResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Codes: LAST_SYSTEM_ADMIN, LAST_HOSPITAL_ADMIN.',
  })
  disableUser(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.systemAdmin.disableUser(context, request, id);
  }

  @Post('users/:id/enable')
  @ApiOperation({ summary: 'Enable a user' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: SystemUserStatusResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: IDENTIFIER_IN_USE.',
  })
  enableUser(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.systemAdmin.enableUser(context, request, id);
  }

  @Get('audit-logs')
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @ApiOperation({
    summary: 'List platform audit logs',
    description:
      'Patient-record change contents are omitted. actorName, hospitalName and targetLabel are display names resolved at read time.',
  })
  @ApiResponse({ status: 200, type: SystemAdminAuditListResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  listAuditLogs(@Query() query: ListAuditLogsDto) {
    return this.systemAdmin.listAuditLogs(query);
  }

  @Get('audit-logs/export')
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
    description:
      'Validated for parity with list filters; does not limit export rows.',
  })
  @ApiOperation({
    summary: 'Export platform audit logs as CSV',
    description:
      'Applies the audit list filters; patient-record changes are redacted. Export is audited and capped by AUDIT_EXPORT_MAX_ROWS.',
  })
  @ApiProduces('text/csv')
  @ApiExtraModels(ErrorResponse)
  @ApiResponse({
    status: 200,
    schema: { type: 'string', format: 'binary' },
    description: 'UTF-8 CSV download.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid filters.',
    content: {
      'application/json': { schema: { $ref: getSchemaPath(ErrorResponse) } },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required.',
    content: {
      'application/json': { schema: { $ref: getSchemaPath(ErrorResponse) } },
    },
  })
  @ApiResponse({
    status: 403,
    description: 'Access denied.',
    content: {
      'application/json': { schema: { $ref: getSchemaPath(ErrorResponse) } },
    },
  })
  @ApiResponse({
    status: 413,
    description: 'Export row cap exceeded.',
    content: {
      'application/json': { schema: { $ref: getSchemaPath(ErrorResponse) } },
    },
  })
  exportAuditLogs(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Query() query: ListAuditLogsDto,
  ) {
    return this.systemAdmin.exportAuditLogs(context, request, query);
  }
}
