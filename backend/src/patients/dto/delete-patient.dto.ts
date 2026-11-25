import { IsOptional, IsString, MaxLength } from 'class-validator';

export class DeletePatientDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
