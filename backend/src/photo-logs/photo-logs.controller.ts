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

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const CLINICAL_ROLES = ['doctor', 'hospital_staff', 'hospital_admin'] as const;
const CAPTURE_ROLES = ['doctor', 'hospital_staff'] as const;

@Controller()
export class PhotoLogsController {
  constructor(private readonly photoLogs: PhotoLogsService) {}

  @Post('patients/:patientId/photos')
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
