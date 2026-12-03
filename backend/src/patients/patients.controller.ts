import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentContext } from '../auth/decorators/current-context.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthContext } from '../auth/auth.types';
import { ObtainConsentDto } from '../consent/dto/obtain-consent.dto';
import { ConsentService } from '../consent/consent.service';
import { CreatePatientDto } from './dto/create-patient.dto';
import { DeletePatientDto } from './dto/delete-patient.dto';
import { ListPatientsDto } from './dto/list-patients.dto';
import { UpdatePatientDto } from './dto/update-patient.dto';
import { ReplacePatientTagsDto } from './dto/tag.dto';
import { WithdrawConsentDto } from './dto/withdraw-consent.dto';
import { PatientsService } from './patients.service';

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

  @Get(':id/consent')
  @Roles('doctor', 'hospital_staff', 'hospital_admin')
  getConsent(
    @CurrentContext() context: AuthContext,
    @Param('id', ParseUUIDPipe) patientId: string,
  ) {
    if (!context.hospitalId) throw new ForbiddenException();
    return this.consent.getPatientConsent(patientId, context.hospitalId);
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
