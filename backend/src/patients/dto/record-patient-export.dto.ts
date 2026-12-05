import { IsIn } from 'class-validator';

export const PATIENT_EXPORT_KINDS = [
  'patient_summary',
  'photo_report',
  'comparison_sheet',
  'consent',
  'photos_zip',
] as const;

export class RecordPatientExportDto {
  @IsIn(PATIENT_EXPORT_KINDS)
  kind!: (typeof PATIENT_EXPORT_KINDS)[number];
}
