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
import {
  HospitalAdminAuditListResponse,
  HospitalAccessLogResponse,
} from '../audit/admin-audit.docs';
import {
  AdminConsentVersion,
  AdminConsentVersionListItem,
  HospitalSettingsResponse,
  OutdatedConsentPatient,
} from './hospital-consent.docs';
import {
  HospitalRoleRemovalResponse,
  HospitalRoleResponse,
  HospitalUserListResponse,
  HospitalUserResponse,
} from './hospital-users.docs';

@ApiTags('Hospital administration')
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
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @ApiOperation({ summary: 'List hospital users' })
  @ApiResponse({ status: 200, type: HospitalUserListResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  listUsers(
    @CurrentContext() context: AuthContext,
    @Query() query: ListHospitalUsersDto,
  ) {
    return this.hospitalAdmin.listUsers(this.hospitalId(context), query);
  }

  @Get('users/:id')
  @ApiOperation({
    summary: 'Get a hospital user',
    description: 'Emails from other hospitals are not exposed.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: HospitalUserResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  getUser(
    @CurrentContext() context: AuthContext,
    @Param('id', new ParseUUIDPipe()) userId: string,
  ) {
    return this.hospitalAdmin.getUser(this.hospitalId(context), userId);
  }

  @Patch('users/:id')
  @ApiOperation({ summary: 'Update a hospital user' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: UpdateHospitalUserDto })
  @ApiResponse({ status: 200, type: HospitalUserResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Codes: USER_NOT_ACTIVE, DUPLICATE_IDENTIFIER.',
  })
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
  @ApiOperation({ summary: 'Grant a hospital role' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: AddHospitalRoleDto })
  @ApiResponse({ status: 201, type: HospitalRoleResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: USER_NOT_ACTIVE.',
  })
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
  @ApiOperation({
    summary: 'Remove a hospital role',
    description:
      'Removing the final role requires confirmation and ends the membership.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiParam({
    name: 'role',
    enum: ['hospital_admin', 'hospital_staff', 'doctor'],
  })
  @ApiBody({ type: RemoveHospitalRoleDto, required: false })
  @ApiResponse({ status: 200, type: HospitalRoleRemovalResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description:
      'Codes: CANNOT_REMOVE_OWN_ADMIN, LAST_HOSPITAL_ADMIN, ROLE_REMOVAL_CONFIRMATION_REQUIRED.',
  })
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
  @ApiOperation({ summary: 'List hospital consent statement versions' })
  @ApiResponse({
    status: 200,
    type: AdminConsentVersionListItem,
    isArray: true,
  })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  listConsentVersions(@CurrentContext() context: AuthContext) {
    return this.hospitalAdmin.listConsentVersions(this.hospitalId(context));
  }

  @Get('consent/versions/:id')
  @ApiOperation({ summary: 'Get a hospital consent statement version' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: AdminConsentVersion })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  getConsentVersion(
    @CurrentContext() context: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.hospitalAdmin.getConsentVersion(this.hospitalId(context), id);
  }

  @Post('consent/versions')
  @ApiOperation({ summary: 'Create a draft consent statement version' })
  @ApiResponse({ status: 201, type: AdminConsentVersion })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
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
  @ApiOperation({ summary: 'Update draft consent translations' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: UpdateConsentTranslationsDto })
  @ApiResponse({ status: 200, type: AdminConsentVersion })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: CONSENT_VERSION_IMMUTABLE.',
  })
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
  @ApiOperation({ summary: 'Preview a consent statement version' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: AdminConsentVersion })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  previewConsentVersion(
    @CurrentContext() context: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.hospitalAdmin.getConsentVersion(this.hospitalId(context), id);
  }

  @Post('consent/versions/:id/publish')
  @ApiOperation({ summary: 'Publish a draft consent statement version' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: PublishConsentVersionDto })
  @ApiResponse({ status: 201, type: AdminConsentVersion })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description:
      'Codes: CONSENT_VERSION_IMMUTABLE, CONSENT_TRANSLATIONS_REQUIRED.',
  })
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
  @ApiOperation({ summary: 'List patients with an older valid consent' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: OutdatedConsentPatient, isArray: true })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: CONSENT_VERSION_NOT_PUBLISHED.',
  })
  getOutdatedPatients(
    @CurrentContext() context: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.hospitalAdmin.getOutdatedPatients(this.hospitalId(context), id);
  }

  @Get('hospital')
  @ApiOperation({ summary: 'Get current hospital settings' })
  @ApiResponse({ status: 200, type: HospitalSettingsResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  getHospital(@CurrentContext() context: AuthContext) {
    return this.hospitalAdmin.getHospital(this.hospitalId(context));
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
    summary: 'List hospital audit logs',
    description:
      'actorName, targetLabel and patientLabel are display names resolved at read time.',
  })
  @ApiResponse({ status: 200, type: HospitalAdminAuditListResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  listAuditLogs(
    @CurrentContext() context: AuthContext,
    @Query() query: ListHospitalAuditLogsDto,
  ) {
    return this.hospitalAdmin.listAuditLogs(this.hospitalId(context), query);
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
    summary: 'Export hospital audit logs as CSV',
    description:
      'Applies the hospital audit list filters. Export is audited and capped by AUDIT_EXPORT_MAX_ROWS.',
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
    status: 404,
    description: 'Hospital context not found.',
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
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @ApiOperation({
    summary: 'List hospital access events',
    description: 'Includes VIEW, PRINT and EXPORT events.',
  })
  @ApiResponse({ status: 200, type: HospitalAccessLogResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  listAccessLog(
    @CurrentContext() context: AuthContext,
    @Query() query: ListHospitalAccessLogDto,
  ) {
    return this.hospitalAdmin.listAccessLog(this.hospitalId(context), query);
  }
}
