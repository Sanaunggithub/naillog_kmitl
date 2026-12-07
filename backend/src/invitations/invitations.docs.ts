import { ApiProperty } from '@nestjs/swagger';

export class InvitationPreviewResponse {
  @ApiProperty({ example: '<sender name>' })
  sender: string;

  @ApiProperty({ type: String, nullable: true, example: '<hospital name>' })
  hospital: string | null;

  @ApiProperty({ type: [String], example: ['doctor'] })
  roles: string[];

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt: Date;

  @ApiProperty({ enum: ['new', 'existing'] })
  suggestedFlow: string;
}

export class InvitationAcceptedResponse {
  @ApiProperty({ example: true })
  accepted: boolean;

  @ApiProperty({ enum: ['app', 'hospital_admin_web', 'system_admin_web'] })
  loginInterface: string;
}

export class InvitationCreatedResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<email>' })
  email: string;

  @ApiProperty({ example: 'pending' })
  status: string;

  @ApiProperty({ type: [String], example: ['doctor'] })
  roles: string[];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt: Date;
}

class InvitationSender {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<sender name>' })
  name: string;
}

class InvitationListItem extends InvitationCreatedResponse {
  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  hospitalId: string | null;

  @ApiProperty({ type: String, nullable: true, example: '<hospital name>' })
  hospitalName: string | null;

  @ApiProperty({ type: InvitationSender })
  sender: InvitationSender;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  acceptedAt: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  revokedAt: Date | null;
}

export class InvitationListResponse {
  @ApiProperty({ type: [InvitationListItem] })
  items: InvitationListItem[];

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  nextCursor: string | null;
}

export class InvitationResentResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ enum: ['pending'] })
  status: string;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt: Date;
}

export class InvitationRevokedResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ enum: ['revoked'] })
  status: string;

  @ApiProperty({ type: String, format: 'date-time' })
  revokedAt: Date;
}
