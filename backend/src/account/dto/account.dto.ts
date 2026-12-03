import {
  Allow,
  IsEmail,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  firstName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  lastName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  title?: string | null;

  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  gender?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phoneNumber?: string | null;

  @IsOptional()
  @IsIn(['thai_national_id', 'passport'])
  identityDocumentType?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  identityDocumentNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  medicalLicenseNumber?: string | null;

  @Allow()
  roles?: unknown;

  @Allow()
  status?: unknown;

  @Allow()
  email?: unknown;
}

export class EmailChangeDto {
  @IsEmail()
  @MaxLength(254)
  newEmail!: string;
}

export class ConfirmEmailChangeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  token!: string;
}

export class HospitalPreferenceQueryDto {
  @IsUUID()
  hospitalId!: string;
}

export class UpdatePreferencesDto {
  @IsOptional()
  @IsIn(['en', 'th'])
  language?: string | null;

  @IsOptional()
  @IsIn(['clinical', 'dermoscope'])
  defaultImagingMode?: string | null;

  @IsOptional()
  @IsIn(['newest_first', 'oldest_first'])
  gallerySortOrder?: string | null;

  @IsOptional()
  @IsObject()
  notificationSettings?: Record<string, unknown> | null;
}
