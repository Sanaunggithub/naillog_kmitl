import { ApiProperty } from '@nestjs/swagger';

class HistoryUser {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: 'Doctor Name' })
  name: string;
}

class HistoryItem {
  @ApiProperty({ example: '123' })
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  occurredAt: Date;

  @ApiProperty({ example: 'UPDATED' })
  action: string;

  @ApiProperty({ example: 'patient' })
  itemType: string;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  itemId: string | null;

  @ApiProperty({ type: HistoryUser, nullable: true })
  user: HistoryUser | null;

  @ApiProperty({ type: String, nullable: true, example: 'doctor' })
  role: string | null;

  @ApiProperty({
    nullable: true,
    description: 'Redacted audit changes; the value may be any JSON type.',
    oneOf: [
      { type: 'object', additionalProperties: true },
      { type: 'array', items: {} },
      { type: 'string' },
      { type: 'number' },
      { type: 'boolean' },
    ],
  })
  changes: unknown;
}

export class PatientHistoryResponse {
  @ApiProperty({ type: [HistoryItem] })
  items: HistoryItem[];

  @ApiProperty({ type: String, nullable: true, example: '123' })
  nextCursor: string | null;
}
