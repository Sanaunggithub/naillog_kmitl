import {
  Controller,
  Body,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Interfaces } from '../auth/decorators/interfaces.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { ListBackupsDto, UpdateBackupRetentionDto } from './backup.dto';
import { BackupService } from './backup.service';
import { BackupRetentionService } from './backup-retention.service';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import {
  BackupDetailResponse,
  BackupListResponse,
  BackupRetentionResponse,
  BackupStartedResponse,
} from './backup.docs';

@ApiTags('System admin backups')
@Controller('system-admin/backups')
@Interfaces('system_admin_web')
@Roles('system_admin')
export class BackupController {
  constructor(
    private readonly backups: BackupService,
    private readonly retention: BackupRetentionService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Start an on-demand backup' })
  @ApiResponse({ status: 202, type: BackupStartedResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: BACKUP_IN_PROGRESS.',
  })
  start(@CurrentContext() context: AuthContext, @Req() request: Request) {
    return this.backups.startOnDemand(context, request);
  }

  @Get()
  @ApiOperation({ summary: 'List backup runs' })
  @ApiQuery({
    name: 'cursor',
    required: false,
    type: String,
    format: 'uuid',
    example: '<uuid>',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @ApiResponse({ status: 200, type: BackupListResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  list(@Query() query: ListBackupsDto) {
    return this.backups.list(query);
  }

  @Get('retention')
  @ApiOperation({ summary: 'Get backup retention policies' })
  @ApiResponse({ status: 200, type: BackupRetentionResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  getRetention() {
    return this.retention.getPolicies();
  }

  @Put('retention')
  @ApiOperation({ summary: 'Update backup retention policies' })
  @ApiBody({ type: UpdateBackupRetentionDto })
  @ApiResponse({ status: 200, type: BackupRetentionResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  updateRetention(
    @Body() input: UpdateBackupRetentionDto,
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
  ) {
    return this.retention.updatePolicies(input, context, request);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get backup run and artifact details' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: BackupDetailResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.backups.get(id);
  }
}
