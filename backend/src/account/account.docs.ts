import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class AccountHospital {
  @ApiProperty({ example: '<uuid>' }) hospitalId: string;
  @ApiProperty({ example: '<hospital name>' }) hospitalName: string;
  @ApiPropertyOptional({ example: '<email>' }) email?: string;
  @ApiPropertyOptional({ type: [String] }) roles?: string[];
}

export class AccountResponse {
  @ApiProperty({ example: '<first name>' }) firstName: string;
  @ApiProperty({ example: '<last name>' }) lastName: string;
  @ApiProperty({ type: String, nullable: true }) title: string | null;
  @ApiProperty({ type: String, nullable: true }) gender: string | null;
  @ApiProperty({ type: String, nullable: true }) phoneNumber: string | null;
  @ApiProperty({ type: String, nullable: true }) identityDocumentType:
    string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Masked value.' })
  identityDocumentNumber: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Masked value.' })
  medicalLicenseNumber: string | null;
  @ApiProperty({ type: [AccountHospital] }) hospitals: AccountHospital[];
  @ApiProperty({ type: AccountHospital, nullable: true })
  currentHospital: AccountHospital | null;
  @ApiProperty({ example: 'doctor' }) currentRole: string;
}

export class PreferencesResponse {
  @ApiProperty({ example: '<uuid>' }) hospitalId: string;
  @ApiProperty({ example: 'en' }) language: string;
  @ApiProperty({ type: String, nullable: true }) defaultImagingMode:
    string | null;
  @ApiProperty({ type: String, nullable: true }) gallerySortOrder:
    string | null;
  @ApiProperty({
    description: 'Stored notification settings JSON.',
    oneOf: [
      { type: 'object', additionalProperties: true },
      { type: 'array', items: {} },
      { type: 'string' },
      { type: 'number' },
      { type: 'boolean' },
    ],
  })
  notificationSettings: unknown;
}

export class EmailChangeRequestedResponse {
  @ApiProperty({ example: '<uuid>' }) id: string;
  @ApiProperty({ enum: ['pending'] }) status: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt: Date;
}

export class EmailChangeConfirmedResponse {
  @ApiProperty({ enum: ['confirmed'] }) status: string;
}
