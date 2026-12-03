import { IsOptional, IsString, IsUUID } from 'class-validator';

export class SwitchContextDto {
  @IsOptional()
  @IsUUID()
  hospitalId?: string;

  @IsOptional()
  @IsString()
  role?: string;
}
