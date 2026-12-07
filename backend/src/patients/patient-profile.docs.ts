import { ApiProperty } from '@nestjs/swagger';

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

class DiagnosisCreator {
  @ApiProperty({ example: '<name>' })
  name: string;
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
