import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ObtainConsentDto } from '../../consent/dto/obtain-consent.dto';

export class PatientFieldsDto {
  /** Leave out (or blank) to have the server assign the next HN, e.g. 000123-69. */
  @IsOptional()
  @IsString()
  @Matches(/^([A-Za-z0-9-]{1,20}|\s*)$/)
  patientHn?: string;

  @IsString()
  @MaxLength(60)
  @Matches(/^[\p{Script=Thai}\p{Script=Latin}\p{M} .'-]+$/u)
  firstName!: string;

  @IsString()
  @MaxLength(60)
  @Matches(/^[\p{Script=Thai}\p{Script=Latin}\p{M} .'-]+$/u)
  lastName!: string;

  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  gender?: 'male' | 'female' | 'other';

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @Matches(/^[A-Za-z]{2}$/)
  nationality?: string;

  @IsOptional()
  @Matches(/^\+?[0-9() .-]{6,32}$/)
  mobilePhone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;
}

export class CreatePatientDto extends PatientFieldsDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => ObtainConsentDto)
  consent?: ObtainConsentDto;

  @IsOptional()
  @IsBoolean()
  confirmDuplicate?: boolean;
}
