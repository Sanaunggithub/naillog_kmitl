import { IsString } from 'class-validator';

export class SetDiagnosisDto {
  @IsString()
  label!: string;
}
