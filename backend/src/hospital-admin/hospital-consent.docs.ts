import { ApiProperty } from '@nestjs/swagger';

export class AdminConsentVersion {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '1' })
  version: string;

  @ApiProperty({ enum: ['draft', 'published', 'superseded'] })
  status: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  effectiveAt: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  publishedAt: Date | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { th: '<Thai statement>', en: '<English statement>' },
  })
  translations: Record<string, string>;
}

export class AdminConsentVersionListItem extends AdminConsentVersion {
  @ApiProperty()
  signedPatientCount: number;
}

export class OutdatedConsentPatient {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<hospital-number>' })
  patientHn: string;

  @ApiProperty({ example: '<first name>' })
  firstName: string;

  @ApiProperty({ example: '<last name>' })
  lastName: string;

  @ApiProperty({ example: '1' })
  consentVersion: string;

  @ApiProperty({ type: String, format: 'date-time' })
  consentedAt: Date;
}

class HospitalConsentStatus {
  @ApiProperty({ enum: ['published', 'missing'] })
  status: string;

  @ApiProperty({ type: String, nullable: true, example: '1' })
  version: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  effectiveAt: Date | null;
}

export class HospitalSettingsResponse {
  @ApiProperty({ example: '<hospital name>' })
  name: string;

  @ApiProperty({ example: '<address>' })
  address: string;

  @ApiProperty({ example: '<phone>' })
  phone: string;

  @ApiProperty({ type: HospitalConsentStatus })
  consent: HospitalConsentStatus;

  @ApiProperty()
  warningNoPublishedConsent: boolean;
}
