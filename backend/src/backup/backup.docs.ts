import { ApiProperty } from '@nestjs/swagger';

export class BackupStartedResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ enum: ['queued'] })
  status: string;
}

class BackupHistoryItem {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startedAt: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completedAt: string | null;

  @ApiProperty({ enum: ['full', 'database', 'photo_storage'] })
  backupType: string;

  @ApiProperty({ enum: ['scheduled', 'on_demand'] })
  triggerType: string;

  @ApiProperty({ enum: ['daily', 'monthly'] })
  retentionClass: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expiresAt: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Byte count as a decimal string.',
  })
  sizeBytes: string | null;

  @ApiProperty({
    enum: [
      'queued',
      'running',
      'completed',
      'failed',
      'partially_failed',
      'cancelled',
    ],
  })
  status: string;

  @ApiProperty({ type: String, nullable: true, example: '<name>' })
  startedBy: string | null;

  @ApiProperty({ type: Number, nullable: true })
  durationMs: number | null;

  @ApiProperty({ type: String, nullable: true })
  errorSummary: string | null;
}

export class BackupListResponse {
  @ApiProperty({ type: [BackupHistoryItem] })
  items: BackupHistoryItem[];

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  nextCursor: string | null;
}

class BackupArtifact {
  @ApiProperty({ enum: ['database', 'photo_storage'] })
  component: string;

  @ApiProperty({ enum: ['pending', 'running', 'completed', 'failed'] })
  status: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Byte count as a decimal string.',
  })
  sizeBytes: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<checksum>' })
  checksum: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<relative-path>' })
  storageLocation: string | null;

  @ApiProperty({ type: String, nullable: true })
  errorSummary: string | null;
}

export class BackupDetailResponse extends BackupHistoryItem {
  @ApiProperty({ type: [BackupArtifact] })
  artifacts: BackupArtifact[];
}

class RetentionPolicy {
  @ApiProperty({ minimum: 1, maximum: 3650 })
  keepCount: number;

  @ApiProperty()
  enabled: boolean;
}

export class BackupRetentionResponse {
  @ApiProperty({
    type: RetentionPolicy,
    example: { keepCount: 30, enabled: true },
  })
  daily: RetentionPolicy;

  @ApiProperty({
    type: RetentionPolicy,
    example: { keepCount: 12, enabled: true },
  })
  monthly: RetentionPolicy;
}
