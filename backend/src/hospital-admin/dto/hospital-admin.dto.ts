import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateIf,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const IDENTITY_TYPE = ['thai_national_id', 'passport'];
const HOSPITAL_ROLES = ['hospital_admin', 'hospital_staff', 'doctor'];

export class ListHospitalUsersDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsIn(HOSPITAL_ROLES)
  role?: string;

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: string;

  @IsOptional()
  @IsUUID()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class UpdateHospitalUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  title?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  firstName?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  lastName?: string;

  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  gender?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phoneNumber?: string | null;

  @IsOptional()
  @IsIn(IDENTITY_TYPE)
  identityDocumentType?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  identityDocumentNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  medicalLicenseNumber?: string | null;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  emailAtThisHospital?: string;
}

export class AddHospitalRoleDto {
  @IsIn(HOSPITAL_ROLES)
  role!: string;
}

export class RemoveHospitalRoleDto {
  @IsOptional()
  @IsBoolean()
  confirm?: boolean;
}

export class UpdateConsentTranslationsDto {
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  th?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  en?: string;
}

export class PublishConsentVersionDto {
  @IsDateString()
  effectiveAt!: string;
}

export class ListHospitalAuditLogsDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  action?: string;

  @IsOptional()
  @IsUUID()
  patientId?: string;

  @IsOptional()
  @Matches(/^\d+$/)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class ListHospitalAccessLogDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsUUID()
  patientId?: string;

  @IsOptional()
  @IsIn(['VIEW', 'PRINT', 'EXPORT'])
  action?: 'VIEW' | 'PRINT' | 'EXPORT';

  @IsOptional()
  @Matches(/^\d+$/)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
