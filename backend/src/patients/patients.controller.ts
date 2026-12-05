import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { ObtainConsentDto } from '../consent/dto/obtain-consent.dto';
import { PrintConsentDocumentDto } from '../consent/dto/print-consent-document.dto';
import { ConsentService } from '../consent/consent.service';
import { CreatePatientDto } from './dto/create-patient.dto';
import { DeletePatientDto } from './dto/delete-patient.dto';
import { ListPatientsDto } from './dto/list-patients.dto';
import { UpdatePatientDto } from './dto/update-patient.dto';
import { ReplacePatientTagsDto } from './dto/tag.dto';
import { SetDiagnosisDto } from './dto/set-diagnosis.dto';
import { RecordPatientExportDto } from './dto/record-patient-export.dto';
import { WithdrawConsentDto } from './dto/withdraw-consent.dto';
import { PatientProfileService } from './patient-profile.service';
import { PatientsService } from './patients.service';

const MAX_PROFILE_PHOTO_BYTES = 25 * 1024 * 1024;
const CLINICAL_ROLES = ['doctor', 'hospital_staff', 'hospital_admin'] as const;

@Controller('patients')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class PatientsController {
  constructor(
    private readonly patients: PatientsService,
    private readonly consent: ConsentService,
    private readonly profile: PatientProfileService,
  ) {}

  @Post()
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  create(
    @CurrentContext() context: AuthContext,
    @Body() input: CreatePatientDto,
    @Req() request: Request,
  ) {
    if (
      context.role !== 'doctor' &&
      context.role !== 'hospital_staff' &&
      context.role !== 'hospital_admin'
    ) {
      throw new ForbiddenException();
    }
    return this.patients.create(context, request, input);
  }

  @Get()
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  list(
    @CurrentContext() context: AuthContext,
    @Query() query: ListPatientsDto,
  ) {
    return this.patients.list(context, query);
  }

  @Get('recent')
  @Roles(...CLINICAL_ROLES)
  recent(@CurrentContext() context: AuthContext) {
    return this.profile.recent(context);
  }

  @Post(':id/photo')
  @Roles(...CLINICAL_ROLES)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PROFILE_PHOTO_BYTES, files: 1 },
    }),
  )
  uploadPatientPhoto(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: Request,
  ) {
    return this.profile.uploadPhoto(context, request, patientId, file);
  }

  @Get(':id/photo/history')
  @Roles(...CLINICAL_ROLES)
  photoHistory(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    return this.profile.photoHistory(context, patientId);
  }

  @Delete(':id/photo')
  @Roles(...CLINICAL_ROLES)
  deletePatientPhoto(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Req() request: Request,
  ) {
    return this.profile.deleteCurrentPhoto(context, request, patientId);
  }

  @Put(':id/diagnosis')
  @Roles(...CLINICAL_ROLES)
  setDiagnosis(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Body() input: SetDiagnosisDto,
    @Req() request: Request,
  ) {
    return this.profile.setDiagnosis(context, request, patientId, input.label);
  }

  @Delete(':id/diagnosis')
  @Roles(...CLINICAL_ROLES)
  clearDiagnosis(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Req() request: Request,
  ) {
    return this.profile.clearDiagnosis(context, request, patientId);
  }

  @Get(':id/diagnosis/history')
  @Roles(...CLINICAL_ROLES)
  diagnosisHistory(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    return this.profile.diagnosisHistory(context, patientId);
  }

  @Get(':id/consent')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  getConsent(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.consent.getPatientConsent(patientId, context.hospitalId);
  }

  @Get(':id/consent/document')
  @Roles(...CLINICAL_ROLES)
  getConsentDocument(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.consent.getPatientConsentDocument(
      patientId,
      context.hospitalId,
      context,
      request,
    );
  }

  @Post(':id/consent/document/print')
  @Roles(...CLINICAL_ROLES)
  @HttpCode(204)
  async printConsentDocument(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Body() input: PrintConsentDocumentDto,
    @Req() request: Request,
  ): Promise<void> {
    if (!context.hospitalId) throw new ForbiddenException();
    await this.consent.recordConsentDocumentPrint(
      patientId,
      context.hospitalId,
      context,
      request,
      input.format,
    );
  }

  @Post(':id/consent')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  signConsent(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Body() input: ObtainConsentDto,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.consent.signPendingConsent(
      patientId,
      context.hospitalId,
      context,
      request,
      input,
    );
  }

  @Post(':id/consent/withdraw')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  withdrawConsent(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Body() input: WithdrawConsentDto,
    @Req() request: Request,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.consent.withdrawConsent(
      patientId,
      context.hospitalId,
      context,
      request,
      input.reason,
    );
  }

  @Post(':id/exports')
  @Roles(...CLINICAL_ROLES)
  @HttpCode(204)
  async recordExport(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Body() input: RecordPatientExportDto,
    @Req() request: Request,
  ): Promise<void> {
    await this.patients.recordExport(context, request, patientId, input.kind);
  }

  @Get(':id')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  getById(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Req() request: Request,
  ) {
    return this.patients.getById(context, request, patientId);
  }

  @Put(':id/tags')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  replaceTags(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Body() input: ReplacePatientTagsDto,
  ) {
    return this.patients.replaceTags(context, patientId, input.tagIds);
  }

  @Post(':id/hide')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  hide(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    return this.patients.hide(context, patientId);
  }

  @Post(':id/unhide')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  unhide(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    return this.patients.unhide(context, patientId);
  }

  @Patch(':id')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  update(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Body() input: UpdatePatientDto,
    @Req() request: Request,
  ) {
    return this.patients.update(context, request, patientId, input);
  }

  @Delete(':id')
  @Roles('hospital_admin')
  softDelete(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Body() input: DeletePatientDto = {},
    @Req() request: Request,
  ) {
    return this.patients.softDelete(context, request, patientId, input.reason);
  }

  @Post(':id/restore')
  @Roles('hospital_admin')
  restore(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Req() request: Request,
  ) {
    return this.patients.restore(context, request, patientId);
  }
}
