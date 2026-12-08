import { IsIn, IsOptional } from 'class-validator';

export class PatientReportQueryDto {
  @IsOptional()
  @IsIn(['a4', 'letter'])
  pageSize?: 'a4' | 'letter';

  @IsOptional()
  @IsIn(['th', 'en'])
  lang?: 'th' | 'en';
}
