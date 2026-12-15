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
  Res,
  UploadedFile,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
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
import { EditDiagnosisRecordDto } from './dto/edit-diagnosis-record.dto';
import { RecordPatientExportDto } from './dto/record-patient-export.dto';
import { WithdrawConsentDto } from './dto/withdraw-consent.dto';
import { PatientProfileService } from './patient-profile.service';
import {
  PatientReportsService,
  ReportCapacityException,
} from './patient-reports.service';
import type { GeneratedReport } from './patient-reports.service';
import { PatientsService } from './patients.service';
import { PatientReportQueryDto } from './dto/patient-report-query.dto';
import {
  PatientPhotoComparisonQueryDto,
  PatientPhotoReportQueryDto,
} from './dto/patient-photo-report-query.dto';
import { PatientPhotosZipQueryDto } from './dto/patient-photos-zip-query.dto';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';
import {
  PatientPhotoHistoryResponse,
  PatientPhotoUploadResponse,
} from './patient-photo.docs';
import {
  DiagnosisClearResponse,
  DiagnosisConflictResponse,
  DiagnosisEditResponse,
  DiagnosisHistoryItem,
  DiagnosisUpdateResponse,
  DiagnosisVersionItem,
  RecentPatientItem,
  SuccessResponse,
} from './patient-profile.docs';
import {
  NextPatientHnResponse,
  PatientConflictResponse,
  PatientDetailResponse,
  PatientHiddenResponse,
  PatientListResponse,
  PatientResponse,
  PatientTagsResponse,
} from './patients.docs';
import { ApiExtraModels, getSchemaPath } from '@nestjs/swagger';
import {
  PatientConsentDocumentResponse,
  PatientConsentResponse,
  PendingPatientConsentResponse,
  SignedPatientConsentResponse,
  WithdrawnPatientConsentResponse,
} from '../consent/consent.docs';

const MAX_PROFILE_PHOTO_BYTES = 25 * 1024 * 1024;
const CLINICAL_ROLES = ['doctor', 'hospital_staff', 'hospital_admin'] as const;

@ApiTags('Patients')
@ApiExtraModels(PatientConsentResponse, PendingPatientConsentResponse)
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
    private readonly reports: PatientReportsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Create a patient',
    description:
      'A published statement is required. Doctors and staff must include signed consent; hospital administrators may create a patient with pending consent.',
  })
  @ApiBody({
    type: CreatePatientDto,
    examples: {
      signedConsent: {
        summary: 'Patient with signed consent',
        value: {
          firstName: '<first name>',
          lastName: '<last name>',
          consent: {
            language: 'en',
            signatureImage: '<base64-encoded-png>',
            signerName: '<name>',
            signerRole: 'patient',
          },
        },
      },
    },
  })
  @ApiResponse({ status: 201, type: PatientResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: PatientConflictResponse,
    description: 'Codes: POSSIBLE_DUPLICATE, HN_EXISTS, CONSENT_NOT_PUBLISHED.',
  })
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
  @ApiOperation({
    summary: 'List patients',
    description:
      'Profile photo URLs expire after five minutes. Including deleted patients is restricted to hospital administrators.',
  })
  @ApiQuery({ name: 'search', required: false, type: String, maxLength: 100 })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['lastVisit', 'name', 'createdAt'],
    default: 'lastVisit',
  })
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
  @ApiQuery({
    name: 'includeDeleted',
    required: false,
    type: Boolean,
    default: false,
  })
  @ApiQuery({
    name: 'tagIds',
    required: false,
    type: String,
    description: 'Comma-separated UUIDs or repeated tagIds parameters.',
  })
  @ApiQuery({
    name: 'addedByMe',
    required: false,
    type: Boolean,
    default: false,
  })
  @ApiQuery({
    name: 'showHidden',
    required: false,
    type: Boolean,
    default: false,
  })
  @ApiResponse({ status: 200, type: PatientListResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  list(
    @CurrentContext() context: AuthContext,
    @Query() query: ListPatientsDto,
  ) {
    return this.patients.list(context, query);
  }

  @Get('next-hn')
  @ApiOperation({
    summary: 'Preview the next automatic patient HN',
    description:
      'Format 000123-69: running number per hospital and the Thai Buddhist year. The final HN is assigned when the patient is created without patientHn.',
  })
  @ApiResponse({ status: 200, type: NextPatientHnResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  nextHn(@CurrentContext() context: AuthContext) {
    return this.patients.nextHn(context);
  }

  @Get('recent')
  @ApiOperation({
    summary: 'List recently viewed patients',
    description:
      'Returns up to five patients. Profile photo URLs expire after five minutes.',
  })
  @ApiResponse({ status: 200, type: RecentPatientItem, isArray: true })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  recent(@CurrentContext() context: AuthContext) {
    return this.profile.recent(context);
  }

  @Post(':id/photo')
  @ApiOperation({
    summary: 'Upload a patient profile photo',
    description:
      'JPEG, PNG, and HEIC are supported; maximum file size is 25 MiB. The thumbnail URL expires after five minutes.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({ status: 201, type: PatientPhotoUploadResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({ status: 413, type: ErrorResponse })
  @ApiResponse({ status: 415, type: ErrorResponse })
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
  @ApiOperation({
    summary: 'List patient profile photo history',
    description: 'Thumbnail URLs are presigned and expire after five minutes.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({
    status: 200,
    type: PatientPhotoHistoryResponse,
    isArray: true,
  })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  photoHistory(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    return this.profile.photoHistory(context, patientId);
  }

  @Delete(':id/photo')
  @ApiOperation({ summary: 'Soft-delete the current patient profile photo' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: SuccessResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  deletePatientPhoto(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Req() request: Request,
  ) {
    return this.profile.deleteCurrentPhoto(context, request, patientId);
  }

  @Put(':id/diagnosis')
  @ApiOperation({ summary: 'Set the patient diagnosis label' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: SetDiagnosisDto })
  @ApiResponse({ status: 200, type: DiagnosisUpdateResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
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
  @ApiOperation({ summary: 'Clear the patient diagnosis label' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: DiagnosisClearResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  clearDiagnosis(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Req() request: Request,
  ) {
    return this.profile.clearDiagnosis(context, request, patientId);
  }

  @Get(':id/diagnosis/history')
  @ApiOperation({ summary: 'List patient diagnosis label history' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: DiagnosisHistoryItem, isArray: true })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  diagnosisHistory(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    return this.profile.diagnosisHistory(context, patientId);
  }

  @Patch(':patientId/diagnoses/:recordId')
  @ApiOperation({ summary: 'Edit a diagnosis history record' })
  @ApiParam({ name: 'patientId', format: 'uuid', example: '<uuid>' })
  @ApiParam({ name: 'recordId', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: EditDiagnosisRecordDto })
  @ApiResponse({ status: 200, type: DiagnosisEditResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({ status: 409, type: DiagnosisConflictResponse })
  @Roles(...CLINICAL_ROLES)
  editDiagnosisRecord(
    @CurrentContext() context: AuthContext,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('recordId', ParseUUIDPipe) recordId: string,
    @Body() input: EditDiagnosisRecordDto,
    @Req() request: Request,
  ) {
    return this.profile.editDiagnosisRecord(
      context,
      request,
      patientId,
      recordId,
      input,
    );
  }

  @Get(':patientId/diagnoses/:recordId/versions')
  @ApiOperation({ summary: 'List versions of a diagnosis history record' })
  @ApiParam({ name: 'patientId', format: 'uuid', example: '<uuid>' })
  @ApiParam({ name: 'recordId', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: DiagnosisVersionItem, isArray: true })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  diagnosisRecordVersions(
    @CurrentContext() context: AuthContext,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('recordId', ParseUUIDPipe) recordId: string,
  ) {
    return this.profile.diagnosisRecordVersions(context, patientId, recordId);
  }

  @Get(':id/consent')
  @ApiOperation({
    summary: 'Get the latest patient consent',
    description: 'The signature URL, when present, expires after five minutes.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({
    status: 200,
    schema: {
      oneOf: [
        { $ref: getSchemaPath(PatientConsentResponse) },
        { $ref: getSchemaPath(PendingPatientConsentResponse) },
      ],
    },
  })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  getConsent(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.consent.getPatientConsent(patientId, context.hospitalId);
  }

  @Get(':id/consent/document')
  @ApiOperation({
    summary: 'View the patient consent document',
    description:
      'Includes the exact signed statement when consent exists. Signature URLs expire after five minutes. Viewing is audited.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({
    status: 200,
    schema: {
      allOf: [
        { $ref: getSchemaPath(PatientConsentDocumentResponse) },
        {
          oneOf: [
            { $ref: getSchemaPath(PatientConsentResponse) },
            { $ref: getSchemaPath(PendingPatientConsentResponse) },
          ],
        },
      ],
    },
  })
  @ApiExtraModels(PatientConsentDocumentResponse)
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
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

  @Get(':id/reports/consent')
  @ApiOperation({ summary: 'Download the signed consent report as a PDF' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiQuery({ name: 'pageSize', required: false, enum: ['a4', 'letter'] })
  @ApiQuery({ name: 'lang', required: false, enum: ['th', 'en'] })
  @ApiResponse({ status: 200, description: 'PDF consent report' })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({ status: 503, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  async downloadConsentReport(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Query() query: PatientReportQueryDto,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!context.hospitalId) throw new ForbiddenException();
    try {
      const report = await this.reports.consentReport(
        patientId,
        context,
        request,
        query,
      );
      setPdfResponse(response, report, 'consent');
      response.send(report.buffer);
    } catch (error) {
      setCapacityRetryHeader(error, response);
      throw error;
    }
  }

  @Get(':id/reports/summary')
  @ApiOperation({ summary: 'Download the patient summary as a PDF' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiQuery({ name: 'pageSize', required: false, enum: ['a4', 'letter'] })
  @ApiQuery({ name: 'lang', required: false, enum: ['th', 'en'] })
  @ApiResponse({ status: 200, description: 'PDF patient summary' })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({ status: 503, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  async downloadPatientSummary(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Query() query: PatientReportQueryDto,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!context.hospitalId) throw new ForbiddenException();
    try {
      const report = await this.reports.patientSummary(
        patientId,
        context,
        request,
        query,
      );
      setPdfResponse(response, report, 'summary');
      response.send(report.buffer);
    } catch (error) {
      setCapacityRetryHeader(error, response);
      throw error;
    }
  }

  @Get(':id/reports/photos')
  @ApiOperation({ summary: 'Download a filtered patient photo report as PDF' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiQuery({ name: 'logIds', required: false, type: String, isArray: true })
  @ApiQuery({
    name: 'areas',
    required: false,
    enum: ['left_hand', 'right_hand', 'left_foot', 'right_foot'],
    isArray: true,
  })
  @ApiQuery({ name: 'digits', required: false, type: Number, isArray: true })
  @ApiQuery({
    name: 'modes',
    required: false,
    enum: ['clinical', 'dermoscope'],
    isArray: true,
  })
  @ApiQuery({ name: 'photosPerPage', required: false, enum: [1, 2, 4, 6] })
  @ApiQuery({ name: 'pageSize', required: false, enum: ['a4', 'letter'] })
  @ApiQuery({ name: 'lang', required: false, enum: ['th', 'en'] })
  @ApiResponse({ status: 200, description: 'PDF photo report' })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({ status: 422, type: ErrorResponse })
  @ApiResponse({ status: 503, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  async downloadPatientPhotoReport(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Query() query: PatientPhotoReportQueryDto,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!context.hospitalId) throw new ForbiddenException();
    try {
      const report = await this.reports.patientPhotoReport(
        patientId,
        context,
        request,
        query,
      );
      setPdfResponse(response, report, 'photos');
      response.send(report.buffer);
    } catch (error) {
      setCapacityRetryHeader(error, response);
      throw error;
    }
  }

  @Get(':id/reports/comparison')
  @ApiOperation({ summary: 'Download a patient photo comparison PDF' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiQuery({ name: 'photoIds', required: true, type: String, isArray: true })
  @ApiQuery({ name: 'pageSize', required: false, enum: ['a4', 'letter'] })
  @ApiQuery({ name: 'lang', required: false, enum: ['th', 'en'] })
  @ApiResponse({ status: 200, description: 'PDF comparison sheet' })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({ status: 503, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  async downloadPatientPhotoComparison(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Query() query: PatientPhotoComparisonQueryDto,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!context.hospitalId) throw new ForbiddenException();
    try {
      const report = await this.reports.patientPhotoComparison(
        patientId,
        context,
        request,
        query,
      );
      setPdfResponse(response, report, 'comparison');
      response.send(report.buffer);
    } catch (error) {
      setCapacityRetryHeader(error, response);
      throw error;
    }
  }

  @Get(':id/exports/photos.zip')
  @ApiOperation({ summary: 'Download original patient photos as a ZIP' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiQuery({ name: 'photoIds', required: false, type: String, isArray: true })
  @ApiQuery({ name: 'logIds', required: false, type: String, isArray: true })
  @ApiResponse({ status: 200, description: 'Streaming ZIP of original photos' })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({ status: 422, type: ErrorResponse })
  @Roles(...CLINICAL_ROLES)
  async exportPatientPhotosZip(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Query() query: PatientPhotosZipQueryDto,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!context.hospitalId) throw new ForbiddenException();
    const prepared = await this.reports.preparePatientPhotosZip(
      patientId,
      context,
      request,
      query,
    );
    setZipResponse(response, prepared.patientHn, prepared.generatedAt);
    this.reports.streamPatientPhotosZip(prepared, response);
  }

  @Post(':id/consent/document/print')
  @ApiOperation({ summary: 'Record a consent document print or export' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: PrintConsentDocumentDto })
  @ApiResponse({ status: 204, description: 'Print or export recorded.' })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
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
  @ApiOperation({ summary: 'Sign patient consent' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: ObtainConsentDto })
  @ApiResponse({ status: 201, type: SignedPatientConsentResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: CONSENT_NOT_PUBLISHED.',
  })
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
  @ApiOperation({ summary: 'Withdraw patient consent' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: WithdrawConsentDto })
  @ApiResponse({ status: 201, type: WithdrawnPatientConsentResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: ErrorResponse,
    description: 'Code: CONSENT_NOT_VALID.',
  })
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
  @ApiOperation({ summary: 'Record a patient data export' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: RecordPatientExportDto })
  @ApiResponse({ status: 204, description: 'Export recorded.' })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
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
  @ApiOperation({
    summary: 'Get patient details',
    description:
      'The profile photo URL expires after five minutes. Viewing is audited.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 200, type: PatientDetailResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  getById(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Req() request: Request,
  ) {
    return this.patients.getById(context, request, patientId);
  }

  @Put(':id/tags')
  @ApiOperation({ summary: 'Replace personal patient tags' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: ReplacePatientTagsDto })
  @ApiResponse({ status: 200, type: PatientTagsResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  replaceTags(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Body() input: ReplacePatientTagsDto,
  ) {
    return this.patients.replaceTags(context, patientId, input.tagIds);
  }

  @Post(':id/hide')
  @ApiOperation({ summary: 'Hide a patient for the current user' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: PatientHiddenResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  hide(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    return this.patients.hide(context, patientId);
  }

  @Post(':id/unhide')
  @ApiOperation({ summary: 'Unhide a patient for the current user' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: PatientHiddenResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  unhide(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    return this.patients.unhide(context, patientId);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a patient',
    description:
      'Provide expectedUpdatedAt from the previously loaded patient to detect stale updates.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: UpdatePatientDto })
  @ApiResponse({ status: 200, type: PatientResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: PatientConflictResponse,
    description: 'Codes: STALE, HN_EXISTS.',
  })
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
  @ApiOperation({ summary: 'Soft-delete a patient' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiBody({ type: DeletePatientDto, required: false })
  @ApiResponse({ status: 200, type: SuccessResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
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
  @ApiOperation({ summary: 'Restore a soft-deleted patient' })
  @ApiParam({ name: 'id', format: 'uuid', example: '<uuid>' })
  @ApiResponse({ status: 201, type: PatientResponse })
  @ApiResponse({ status: 400, type: ErrorResponse })
  @ApiResponse({ status: 401, type: ErrorResponse })
  @ApiResponse({ status: 403, type: ErrorResponse })
  @ApiResponse({ status: 404, type: ErrorResponse })
  @ApiResponse({
    status: 409,
    type: PatientConflictResponse,
    description: 'Code: HN_EXISTS.',
  })
  @Roles('hospital_admin')
  restore(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
    @Req() request: Request,
  ) {
    return this.patients.restore(context, request, patientId);
  }
}

function setPdfResponse(
  response: Response,
  report: GeneratedReport,
  reportType: 'consent' | 'summary' | 'photos' | 'comparison',
): void {
  const safeHn = report.patientHn.replace(/[^A-Za-z0-9_-]/g, '_') || 'unknown';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(report.generatedAt);
  const date = `${parts.find(({ type }) => type === 'year')?.value}${parts.find(({ type }) => type === 'month')?.value}${parts.find(({ type }) => type === 'day')?.value}`;
  response.setHeader('Content-Type', 'application/pdf');
  response.setHeader(
    'Content-Disposition',
    `attachment; filename="patient-${reportType}-${safeHn}-${date}.pdf"`,
  );
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Length', report.buffer.byteLength);
}

function setCapacityRetryHeader(error: unknown, response: Response): void {
  if (error instanceof ReportCapacityException) {
    response.setHeader('Retry-After', '1');
  }
}

function setZipResponse(
  response: Response,
  patientHn: string,
  generatedAt: Date,
): void {
  const safeHn = patientHn.replace(/[^A-Za-z0-9_-]/g, '_') || 'unknown';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(generatedAt);
  const date = `${parts.find(({ type }) => type === 'year')?.value}${parts.find(({ type }) => type === 'month')?.value}${parts.find(({ type }) => type === 'day')?.value}`;
  response.setHeader('Content-Type', 'application/zip');
  response.setHeader(
    'Content-Disposition',
    `attachment; filename="patient-photos-${safeHn}-${date}.zip"`,
  );
  response.setHeader('Cache-Control', 'no-store');
}
