import { IsOptional, IsString, MaxLength } from 'class-validator';

export class DeleteRecordDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
