import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class AdminAuditEntry {
  @ApiProperty({ example: '123' })
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  occurredAt: Date;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  userId: string | null;

  @ApiProperty({ type: String, nullable: true })
  role: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  hospitalId: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  sessionId: string | null;

  @ApiProperty({ example: 'UPDATED' })
  action: string;

  @ApiProperty({ example: 'patient' })
  itemType: string;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  itemId: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  patientId: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'JSON changes; omitted for patient-record entries in the system-admin view.',
    oneOf: [
      { type: 'object', additionalProperties: true },
      { type: 'array', items: {} },
      { type: 'string' },
      { type: 'number' },
      { type: 'boolean' },
    ],
  })
  changes?: unknown;

  @ApiProperty({ type: String, nullable: true })
  interface: string | null;

  @ApiProperty({ type: String, nullable: true })
  device: string | null;

  @ApiProperty({ type: String, nullable: true })
  ipAddress: string | null;
}

export class AdminAuditListResponse {
  @ApiProperty({ type: [AdminAuditEntry] })
  items: AdminAuditEntry[];

  @ApiProperty({ type: String, nullable: true, example: '123' })
  nextCursor: string | null;
}

class SystemAdminAuditEntry extends AdminAuditEntry {
  @ApiProperty({
    type: String,
    nullable: true,
    example: '<name>',
    description: 'Display name of the acting user, or null if unknown.',
  })
  actorName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '<hospital-name>',
    description: 'English name of the hospital context, or null.',
  })
  hospitalName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '<label>',
    description:
      'Readable label for user (name), hospital (name) and invitation (email) targets; null for other item types, including all patient-record items.',
  })
  targetLabel: string | null;
}

export class SystemAdminAuditListResponse {
  @ApiProperty({ type: [SystemAdminAuditEntry] })
  items: SystemAdminAuditEntry[];

  @ApiProperty({ type: String, nullable: true, example: '123' })
  nextCursor: string | null;
}

class AccessLogItem {
  @ApiProperty({ example: '123' })
  id: string;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  userId: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<name>' })
  userName: string | null;

  @ApiProperty({ type: String, nullable: true })
  role: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  patientId: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<name>' })
  patientName: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<hospital-number>' })
  patientHn: string | null;

  @ApiProperty({ enum: ['VIEW', 'PRINT', 'EXPORT'] })
  action: string;

  @ApiProperty({ type: String, format: 'date-time' })
  occurredAt: Date;

  @ApiProperty({ type: String, nullable: true })
  ipAddress: string | null;
}

export class HospitalAccessLogResponse {
  @ApiProperty({ type: [AccessLogItem] })
  items: AccessLogItem[];

  @ApiProperty({ type: String, nullable: true, example: '123' })
  nextCursor: string | null;
}

class HospitalAdminAuditEntry extends AdminAuditEntry {
  @ApiProperty({
    type: String,
    nullable: true,
    example: '<name>',
    description: 'Display name of the acting user, or null if unknown.',
  })
  actorName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '<label>',
    description:
      'Readable label for user (name), invitation (email), patient (name and HN) and current-hospital targets; null otherwise. Invitation and patient labels are resolved only within the current hospital (BR-02).',
  })
  targetLabel: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '<name> · HN <hn>',
    description:
      'Name and HN of the related patient of the current hospital, or null.',
  })
  patientLabel: string | null;
}

export class HospitalAdminAuditListResponse {
  @ApiProperty({ type: [HospitalAdminAuditEntry] })
  items: HospitalAdminAuditEntry[];

  @ApiProperty({ type: String, nullable: true, example: '123' })
  nextCursor: string | null;
}
