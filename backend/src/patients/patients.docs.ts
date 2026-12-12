import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ErrorResponse } from '../openapi/responses.docs';

class PatientTag {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: 'Follow-up' })
  name: string;

  @ApiProperty({ example: 'blue' })
  color: string;
}

export class NextPatientHnResponse {
  @ApiProperty({ example: '000123-69' })
  patientHn: string;
}

export class PatientResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<hospital-number>' })
  patientHn: string;

  @ApiProperty({ example: '<first name>' })
  firstName: string;

  @ApiProperty({ example: '<last name>' })
  lastName: string;

  @ApiProperty({ type: String, nullable: true })
  gender: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  dateOfBirth: Date | null;

  @ApiProperty({ type: String, nullable: true, example: 'TH' })
  nationality: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<phone>' })
  mobilePhone: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<email>' })
  email: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  @ApiProperty({ example: 'valid' })
  consentStatus: string;
}

class PatientLogCount {
  @ApiProperty()
  photoLogs: number;
}

export class PatientDetailResponse extends PatientResponse {
  @ApiProperty({ type: PatientLogCount })
  _count: PatientLogCount;

  @ApiProperty({ type: String, nullable: true })
  diagnosisLabel: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastVisit: Date | null;

  @ApiProperty()
  logCount: number;

  @ApiProperty()
  photoCount: number;

  @ApiProperty()
  hidden: boolean;

  @ApiProperty({ type: [PatientTag] })
  tags: PatientTag[];

  @ApiProperty({
    type: String,
    nullable: true,
    example: '<presigned-url>',
    description: 'Presigned profile thumbnail URL; expires after five minutes.',
  })
  photoUrl: string | null;
}

class PatientListItem {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<name>' })
  name: string;

  @ApiProperty({ example: '<hospital-number>' })
  patientHn: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastVisit: Date | null;

  @ApiProperty({ example: 'valid' })
  consentStatus: string;

  @ApiProperty()
  hidden: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '<presigned-url>',
    description: 'Presigned profile thumbnail URL; expires after five minutes.',
  })
  photoUrl: string | null;

  @ApiProperty({ type: [PatientTag] })
  tags: PatientTag[];
}

export class PatientListResponse {
  @ApiProperty({ type: [PatientListItem] })
  items: PatientListItem[];

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  nextCursor: string | null;
}

export class PatientTagsResponse {
  @ApiProperty({ type: [PatientTag] })
  tags: PatientTag[];
}

export class PatientHiddenResponse {
  @ApiProperty()
  hidden: boolean;
}

class MatchingPatient {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<hospital-number>' })
  patientHn: string;

  @ApiProperty({ example: '<first name>' })
  firstName: string;

  @ApiProperty({ example: '<last name>' })
  lastName: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  dateOfBirth: Date | null;
}

export class PatientConflictResponse extends ErrorResponse {
  @ApiPropertyOptional({
    enum: ['POSSIBLE_DUPLICATE', 'HN_EXISTS', 'CONSENT_NOT_PUBLISHED', 'STALE'],
    example: 'HN_EXISTS',
  })
  declare code?: string;

  @ApiPropertyOptional({
    example: '<uuid>',
    description: 'Present for HN_EXISTS when the conflicting patient is known.',
  })
  existingPatientId?: string;

  @ApiPropertyOptional({
    type: [MatchingPatient],
    description: 'Present for POSSIBLE_DUPLICATE.',
  })
  matchingPatients?: MatchingPatient[];

  @ApiPropertyOptional({
    type: PatientResponse,
    description: 'Present for STALE.',
  })
  current?: PatientResponse;
}
