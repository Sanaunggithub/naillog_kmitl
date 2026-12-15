import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Interfaces } from '../auth/decorators/interfaces.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { ErrorResponse } from '../openapi/responses.docs';
import { CreatePhotoExportDto } from './dto/create-photo-export.dto';
import {
  PhotoExportsService,
  type PhotoExportStatus,
  type PhotoExportView,
} from './photo-exports.service';

class PhotoExportResponse implements PhotoExportView {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['pending', 'ready', 'failed'] })
  status!: PhotoExportStatus;
  @ApiProperty({ example: 'Naillog_export_2026-12-10.zip' }) fileName!: string;
  @ApiPropertyOptional({ type: Number, nullable: true })
  patientCount!: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true })
  photoCount!: number | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  createdAt!: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  expiresAt!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Presigned download link; present only when ready.',
  })
  downloadUrl!: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  downloadUrlExpiresAt!: string | null;
}

@ApiTags('Hospital administration')
@Controller('hospital-admin/photo-exports')
@Interfaces('hospital_admin_web')
@Roles('hospital_admin')
export class PhotoExportsController {
  constructor(private readonly exports: PhotoExportsService) {}

  @Post()
  @HttpCode(202)
  @ApiOperation({
    summary: 'Start a photo export (ZIP) for selected patients and dates',
    description:
      'Files are named {HN}_{date}_{area}-D{digit}_{CLIN|DERM}_{nnn} and grouped by patient and photo log. The export is audited (one EXPORT entry per patient with photo ids) before the ZIP is built in the background. Poll GET /hospital-admin/photo-exports/{id}.',
  })
  @ApiBody({ type: CreatePhotoExportDto })
  @ApiResponse({ status: 202, type: PhotoExportResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: EXPORT_IN_PROGRESS.',
  })
  @ApiResponse({
    status: 422,
    type: ErrorResponse,
    description: 'Codes: NO_PHOTOS, EXPORT_TOO_LARGE.',
  })
  @ApiResponse({ status: 503, type: ErrorResponse })
  create(
    @CurrentContext() context: AuthContext,
    @Req() request: Request,
    @Body() input: CreatePhotoExportDto,
  ): Promise<PhotoExportView> {
    return this.exports.create(context, request, input);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Photo export status and download link',
    description:
      'Only the admin who started the export, in the same hospital, can read it.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: PhotoExportResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  get(
    @CurrentContext() context: AuthContext,
    @Param('id', new ParseUUIDPipe({ version: '4' })) exportId: string,
  ): Promise<PhotoExportView> {
    return this.exports.get(context, exportId);
  }
}
