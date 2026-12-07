import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class ListBackupsDto {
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

export class UpdateBackupRetentionDto {
  @IsInt()
  @Min(1)
  @Max(3650)
  daily: number;

  @IsInt()
  @Min(1)
  @Max(3650)
  monthly: number;
}
