import {
  IsDateString,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class UpdatePatientDto {
  @IsDateString()
  expectedUpdatedAt!: string;

  @ValidateIf((_input, value) => value !== undefined)
  @IsString()
  @Matches(/^[A-Za-z0-9-]{1,20}$/)
  patientHn?: string;

  @ValidateIf((_input, value) => value !== undefined)
  @IsString()
  @MaxLength(60)
  @Matches(/^[\p{Script=Thai}\p{Script=Latin}\p{M} .'-]+$/u)
  firstName?: string;

  @ValidateIf((_input, value) => value !== undefined)
  @IsString()
  @MaxLength(60)
  @Matches(/^[\p{Script=Thai}\p{Script=Latin}\p{M} .'-]+$/u)
  lastName?: string;

  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  gender?: 'male' | 'female' | 'other' | null;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string | null;

  @IsOptional()
  @Matches(/^[A-Za-z]{2}$/)
  nationality?: string | null;

  @IsOptional()
  @Matches(/^\+?[0-9() .-]{6,32}$/)
  mobilePhone?: string | null;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string | null;
}
