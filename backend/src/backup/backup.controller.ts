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
  start(@CurrentContext() context: AuthContext, @Req() request: Request) {
    return this.backups.startOnDemand(context, request);
  }

  @Get()
  list(@Query() query: ListBackupsDto) {
    return this.backups.list(query);
  }

  @Get('retention')
  getRetention() {
    return this.retention.getPolicies();
  }

  @Put('retention')
  updateRetention(
    @Body() input: UpdateBackupRetentionDto,
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
  ) {
    return this.retention.updatePolicies(input, context, request);
  }

  @Get(':id')
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.backups.get(id);
  }
}
