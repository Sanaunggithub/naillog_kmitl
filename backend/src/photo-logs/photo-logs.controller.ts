import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpStatus,
  Delete,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UsePipes,
  UseInterceptors,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { CreateNoteDto } from './dto/create-note.dto';
import { DeleteRecordDto } from './dto/delete-record.dto';
import { UpdateNoteDto } from './dto/update-note.dto';
import { UpdatePhotoDto } from './dto/update-photo.dto';
import { UpdatePhotoLogDto } from './dto/update-photo-log.dto';
import { PhotoLogsService } from './photo-logs.service';
import {
  ApiBody,
  ApiConsumes,
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import { SuccessResponse } from '../patients/patient-profile.docs';
import { UploadedPhotoResponse } from './photo-upload.docs';
import { GalleryResponse } from './gallery.docs';
import {
  CreatedNoteResponse,
  DeletedNote,
  DeletedPhoto,
  DeletedPhotoLog,
  NoteChangeResponse,
  NoteVersionsResponse,
  PhotoLogChangeResponse,
  PhotoLogDeleteResponse,
  PhotoLogDetailResponse,
  PhotoLogListResponse,
  RestoredNoteResponse,
} from './photo-logs.docs';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const CLINICAL_ROLES = ['doctor', 'hospital_staff', 'hospital_admin'] as const;
const CAPTURE_ROLES = ['doctor', 'hospital_staff'] as const;

@ApiTags('Photo logs')
@Controller()
export class PhotoLogsController {
  constructor(private readonly photoLogs: PhotoLogsService) {}

  @Post('patients/:patientId/photos')
  @ApiOperation({
    summary: 'Upload a patient nail photo',
    description:
      'Requires valid consent. JPEG, PNG, and HEIC are supported; maximum file size is 25 MiB. Original and thumbnail URLs expire after five minutes. Reusing an idempotency key returns 200 instead of 201.',
  })
  @ApiParam({ name: 'patientId', format: 'uuid', example: '<uuid>' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: [
        'file',
        'area',
        'digit',
        'mode',
        'takenAt',
        'source',
        'clientSessionId',
        'idempotencyKey',
      ],
      properties: {
        file: { type: 'string', format: 'binary' },
        area: {
          type: 'string',
          enum: ['left_hand', 'right_hand', 'left_foot', 'right_foot'],
        },
        digit: { type: 'integer', minimum: 1, maximum: 5 },
        mode: { type: 'string', enum: ['clinical', 'dermoscope'] },
        takenAt: {
          type: 'string',
          format: 'date-time',
          example: '2026-12-01T10:00:00Z',
        },
        source: { type: 'string', enum: ['camera', 'gallery'] },
        clientSessionId: { type: 'string', format: 'uuid', example: '<uuid>' },
        idempotencyKey: { type: 'string', format: 'uuid', example: '<uuid>' },
        deviceType: { type: 'string', maxLength: 100 },
        cropSettings: { type: 'string', description: 'JSON-encoded object.' },
        rotationDegrees: {
          type: 'integer',
          minimum: -32768,
          maximum: 32767,
          default: 0,
        },
        startNewLog: {
          type: 'string',
          enum: ['true', 'false'],
          default: 'false',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    type: UploadedPhotoResponse,
    description: 'Photo created.',
  })
  @ApiResponse({
    status: 200,
    type: UploadedPhotoResponse,
    description: 'Existing idempotent photo.',
  })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({
    status: 403,
    type: ErrorResponse,
    description: 'May include code CONSENT_REQUIRED.',
  })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: IDEMPOTENCY_KEY_REUSED.',
  })
  @ApiResponse({ status: 413, type: ErrorResponse })
  @ApiResponse({ status: 415, type: ErrorResponse })
  @Roles(...CAPTURE_ROLES)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }),
  )
  async upload(
    @CurrentContext() context: AuthContext,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() fields: Record<string, string>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    const result = await this.photoLogs.upload(
      context,
      request,
      patientId,
      file,
      fields,
    );
    response.status(result.idempotent ? HttpStatus.OK : HttpStatus.CREATED);
    return result.photo;
  }

  @Get('patients/:patientId/photo-logs')
  @ApiOperation({ summary: 'List patient photo logs' })
  @ApiParam({ name: 'patientId', format: 'uuid', example: '<uuid>' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @ApiQuery({
    name: 'cursor',
    required: false,
    type: String,
    format: 'uuid',
    example: '<uuid>',
  })
  @ApiQuery({
    name: 'area',
    required: false,
    enum: ['left_hand', 'right_hand', 'left_foot', 'right_foot'],
  })
  @ApiQuery({ name: 'mode', required: false, enum: ['clinical', 'dermoscope'] })
  @ApiQuery({
    name: 'capturedBy',
    required: false,
    type: String,
    format: 'uuid',
    example: '<uuid>',
  })
  @ApiResponse({ status: 200, type: PhotoLogListResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  list(
    @CurrentContext() context: AuthContext,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: Record<string, string>,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.list(context, patientId, query);
  }

  @Get('photo-logs/:id')
  @ApiOperation({
    summary: 'Get a photo log',
    description: 'Viewing is audited.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: PhotoLogDetailResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  getById(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) logId: string,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.getById(context, request, logId);
  }

  @Get('patients/:patientId/photos')
  @ApiOperation({
    summary: 'Get the patient photo gallery',
    description:
      'Photos are grouped by photo log. Presigned original and thumbnail URLs expire after five minutes.',
  })
  @ApiParam({ name: 'patientId', format: 'uuid', example: '<uuid>' })
  @ApiQuery({
    name: 'area',
    required: false,
    enum: ['left_hand', 'right_hand', 'left_foot', 'right_foot'],
  })
  @ApiQuery({
    name: 'digit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 5,
  })
  @ApiQuery({ name: 'mode', required: false, enum: ['clinical', 'dermoscope'] })
  @ApiResponse({ status: 200, type: GalleryResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  gallery(
    @CurrentContext() context: AuthContext,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: Record<string, string>,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.gallery(context, patientId, query);
  }

  @Patch('photos/:id')
  @ApiOperation({
    summary: 'Correct photo metadata',
    description: 'Returned presigned URLs expire after five minutes.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: UpdatePhotoDto })
  @ApiResponse({ status: 200, type: UploadedPhotoResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  updatePhoto(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) photoId: string,
    @Body() input: UpdatePhotoDto,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.updatePhoto(context, request, photoId, input);
  }

  @Delete('photos/:id')
  @ApiOperation({ summary: 'Soft-delete a photo' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: DeleteRecordDto, required: false })
  @ApiResponse({ status: 200, type: SuccessResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  deletePhoto(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) photoId: string,
    @Body() input: DeleteRecordDto = {},
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.deletePhoto(context, request, photoId, input.reason);
  }

  @Post('photos/:id/restore')
  @ApiOperation({
    summary: 'Restore a photo',
    description: 'Returned presigned URLs expire after five minutes.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: UploadedPhotoResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('hospital_admin')
  restorePhoto(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) photoId: string,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.restorePhoto(context, request, photoId);
  }

  @Patch('photo-logs/:id')
  @ApiOperation({ summary: 'Correct a photo log capture time' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: UpdatePhotoLogDto })
  @ApiResponse({ status: 200, type: PhotoLogChangeResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  updateLog(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) logId: string,
    @Body() input: UpdatePhotoLogDto,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.updateLog(context, request, logId, input);
  }

  @Delete('photo-logs/:id')
  @ApiOperation({
    summary: 'Soft-delete a photo log',
    description: 'Photos and notes in the deleted log are hidden.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: DeleteRecordDto, required: false })
  @ApiResponse({ status: 200, type: PhotoLogDeleteResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  deleteLog(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) logId: string,
    @Body() input: DeleteRecordDto = {},
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.deleteLog(context, request, logId, input.reason);
  }

  @Post('photo-logs/:id/restore')
  @ApiOperation({ summary: 'Restore a photo log' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: PhotoLogChangeResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('hospital_admin')
  restoreLog(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) logId: string,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.restoreLog(context, request, logId);
  }

  @Post('photo-logs/:id/notes')
  @ApiOperation({ summary: 'Add a note to a photo log' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: CreateNoteDto })
  @ApiResponse({ status: 201, type: CreatedNoteResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff')
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  createNote(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) logId: string,
    @Body() input: CreateNoteDto,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.createNote(context, request, logId, input);
  }

  @Patch('notes/:id')
  @ApiOperation({
    summary: 'Edit a note',
    description: 'The previous text is retained in version history.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: UpdateNoteDto })
  @ApiResponse({ status: 200, type: NoteChangeResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  updateNote(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) noteId: string,
    @Body() input: UpdateNoteDto,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.updateNote(context, request, noteId, input);
  }

  @Get('notes/:id/versions')
  @ApiOperation({
    summary: 'List previous note versions',
    description: 'Viewing is audited.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: NoteVersionsResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  listNoteVersions(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) noteId: string,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.listNoteVersions(context, request, noteId);
  }

  @Delete('notes/:id')
  @ApiOperation({ summary: 'Soft-delete a note' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: DeleteRecordDto })
  @ApiResponse({ status: 200, type: SuccessResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  deleteNote(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) noteId: string,
    @Body() input: DeleteRecordDto,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.deleteNote(context, request, noteId, input.reason);
  }

  @Post('notes/:id/restore')
  @ApiOperation({ summary: 'Restore a note' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: RestoredNoteResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('hospital_admin')
  restoreNote(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) noteId: string,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.restoreNote(context, request, noteId);
  }

  @Get('patients/:patientId/recently-deleted')
  @ApiOperation({
    summary: 'List recently deleted patient records',
    description: 'Viewing is audited.',
  })
  @ApiParam({ name: 'patientId', format: 'uuid', example: '<uuid>' })
  @ApiExtraModels(DeletedPhotoLog, DeletedPhoto, DeletedNote)
  @ApiResponse({
    status: 200,
    schema: {
      type: 'object',
      required: ['items'],
      properties: {
        items: {
          type: 'array',
          items: {
            oneOf: [
              { $ref: getSchemaPath(DeletedPhotoLog) },
              { $ref: getSchemaPath(DeletedPhoto) },
              { $ref: getSchemaPath(DeletedNote) },
            ],
          },
        },
      },
    },
  })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('hospital_admin')
  recentlyDeleted(
    @CurrentContext() context: AuthContext,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.photoLogs.recentlyDeleted(context, request, patientId);
  }
}
