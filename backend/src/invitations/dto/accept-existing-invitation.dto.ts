import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AcceptExistingInvitationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  token!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(254)
  identifier!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(72)
  password!: string;

  @IsEmail()
  @MaxLength(254)
  emailForHospital!: string;

  @IsOptional()
  @IsBoolean()
  acceptTerms?: boolean;
}
