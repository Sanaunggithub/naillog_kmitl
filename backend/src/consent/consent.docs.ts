import { ApiProperty } from '@nestjs/swagger';

export class CurrentConsentStatementResponse {
  @ApiProperty({ example: '1.0' })
  version: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  effectiveAt: Date | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { th: '<Thai statement>', en: '<English statement>' },
  })
  translations: Record<string, string>;
}

class ConsentSigner {
  @ApiProperty({ example: '<name>' })
  name: string;

  @ApiProperty({ example: 'patient' })
  role: string;

  @ApiProperty({ type: String, nullable: true })
  relationship: string | null;
}

class ConsentObtainer {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<name>' })
  name: string;
}

class ConsentDocumentObtainer extends ConsentObtainer {
  @ApiProperty({ type: String, nullable: true })
  title: string | null;

  @ApiProperty({ example: 'doctor' })
  role: string;
}

class ConsentDocumentPatient {
  @ApiProperty({ example: '<name>' })
  name: string;

  @ApiProperty({ example: '<hospital-number>' })
  hn: string;
}

class ConsentDocumentStatus {
  @ApiProperty({ example: 'valid' })
  status: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  withdrawnAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  withdrawalReason: string | null;
}

export class PendingPatientConsentResponse {
  @ApiProperty({ enum: ['pending'] })
  status: string;
}

export class PatientConsentResponse {
  @ApiProperty({ example: 'valid' })
  status: string;

  @ApiProperty({ example: '<signed statement text>' })
  text: string;

  @ApiProperty({ example: '1.0' })
  version: string;

  @ApiProperty({ enum: ['th', 'en'] })
  language: string;

  @ApiProperty({ type: ConsentSigner })
  signer: ConsentSigner;

  @ApiProperty({ type: String, format: 'date-time' })
  consentedAt: Date;

  @ApiProperty({ type: ConsentObtainer })
  obtainedBy: ConsentObtainer;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  withdrawnAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  withdrawalReason: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '<presigned-url>',
    description: 'Presigned signature URL; expires after five minutes.',
  })
  signatureUrl: string | null;
}

export class PatientConsentDocumentResponse {
  @ApiProperty({
    example: 'valid',
    description: 'Pending when no consent exists.',
  })
  status: string;

  @ApiProperty({ example: '<hospital name>' })
  hospitalName: string;

  @ApiProperty({ type: ConsentDocumentPatient })
  patient: ConsentDocumentPatient;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  signedAt: Date | null;

  @ApiProperty({ type: ConsentDocumentObtainer, nullable: true })
  obtainedBy: ConsentDocumentObtainer | null;

  @ApiProperty({ type: ConsentDocumentStatus })
  consentStatus: ConsentDocumentStatus;
}

export class SignedPatientConsentResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: 'valid' })
  status: string;

  @ApiProperty({ enum: ['th', 'en'] })
  language: string;

  @ApiProperty({ type: ConsentSigner })
  signer: ConsentSigner;

  @ApiProperty({ type: String, format: 'date-time' })
  consentedAt: Date;
}

export class WithdrawnPatientConsentResponse {
  @ApiProperty({ enum: ['withdrawn'] })
  status: string;

  @ApiProperty({ type: String, format: 'date-time' })
  withdrawnAt: Date;
}
