import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';

export class SuccessResponse {
  @ApiProperty({ example: true })
  success: boolean;
}

export class DiagnosisUpdateResponse {
  @ApiProperty({ example: '<diagnosis>' })
  label: string;

  @ApiProperty()
  changed: boolean;
}

export class DiagnosisClearResponse extends SuccessResponse {
  @ApiProperty()
  changed: boolean;
}

export class DiagnosisCreator {
  @ApiProperty({ example: '<name>' })
  name: string;

  @ApiProperty({ type: String, nullable: true })
  title: string | null;
}

export class DiagnosisEditor extends DiagnosisCreator {
  @ApiProperty({ example: 'doctor' })
  role: string;
}

export class DiagnosisHistoryItem {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<diagnosis>' })
  label: string;

  @ApiProperty({ type: DiagnosisCreator })
  createdBy: DiagnosisCreator;

  @ApiProperty({ example: 'doctor' })
  role: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  endedAt: Date | null;

  @ApiProperty({ type: DiagnosisEditor, nullable: true })
  editedBy: DiagnosisEditor | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  editedAt: Date | null;

  @ApiProperty({ example: 1 })
  version: number;
}

export class DiagnosisVersionItem {
  @ApiProperty({ example: 1 })
  version: number;

  @ApiProperty({ example: '<diagnosis>' })
  label: string;

  @ApiProperty({ type: DiagnosisCreator })
  author: DiagnosisCreator;

  @ApiProperty({ example: 'doctor' })
  role: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class DiagnosisEditResponse {
  @ApiPropertyOptional({ example: '<uuid>' })
  id?: string;

  @ApiPropertyOptional({ example: '<diagnosis>' })
  label?: string;

  @ApiPropertyOptional({ example: 2 })
  version?: number;

  @ApiProperty()
  changed: boolean;
}

class DiagnosisCurrentRecord {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<diagnosis>' })
  label: string;

  @ApiProperty({ example: 2 })
  version: number;
}

export class DiagnosisConflictResponse extends ErrorResponse {
  @ApiProperty({ example: 409 })
  declare statusCode: number;

  @ApiPropertyOptional({ example: 'STALE' })
  declare code?: string;

  @ApiPropertyOptional({ type: DiagnosisCurrentRecord })
  current?: DiagnosisCurrentRecord;
}

export class RecentPatientItem {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<name>' })
  name: string;

  @ApiProperty({ example: '<hospital-number>' })
  patientHn: string;

  @ApiProperty({ type: String, format: 'date-time' })
  lastViewedAt: Date;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '<presigned-url>',
    description: 'Presigned profile thumbnail URL; expires after five minutes.',
  })
  photoUrl: string | null;
}
