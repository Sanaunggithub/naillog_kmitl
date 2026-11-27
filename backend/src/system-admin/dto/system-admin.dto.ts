import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Matches,
  Min,
} from 'class-validator';

const INTERNATIONAL_PHONE = /^\+[1-9]\d{7,14}$/;

export class CreateHospitalDto {
  @IsString()
  @MaxLength(120)
  nameEn!: string;

  @IsString()
  @MaxLength(300)
  address!: string;

  @IsString()
  @Matches(INTERNATIONAL_PHONE)
  phone!: string;
}

export class UpdateHospitalDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  nameEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @Matches(INTERNATIONAL_PHONE)
  phone?: string;
}

export class DeleteHospitalDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

export class ListHospitalsDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(['active', 'deleted'])
  status?: 'active' | 'deleted';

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

export class ListUsersDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: 'active' | 'disabled';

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

export class AssignSystemAdminDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class AssignHospitalAdminDto {
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;
}

export class ListAuditLogsDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsUUID()
  hospitalId?: string;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsIn(['system_admin', 'hospital_admin', 'hospital_staff', 'doctor'])
  role?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  action?: string;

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
