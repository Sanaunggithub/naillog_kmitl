import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class InvitationPersonalInfoDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  lastName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  title?: string;

  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  gender?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phoneNumber?: string;

  @IsOptional()
  @IsIn(['thai_national_id', 'passport'])
  identityDocumentType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  identityDocumentNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  medicalLicenseNumber?: string;
}

export class AcceptNewInvitationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  token!: string;

  @ValidateNested()
  @Type(() => InvitationPersonalInfoDto)
  personalInfo!: InvitationPersonalInfoDto;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;

  @IsBoolean()
  acceptTerms!: boolean;

  @IsString()
  @MinLength(1)
  @MaxLength(30)
  termsVersion!: string;
}
