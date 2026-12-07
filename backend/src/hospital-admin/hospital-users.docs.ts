import { ApiProperty } from '@nestjs/swagger';

class HospitalUserListItem {
  @ApiProperty({ example: '<uuid>' })
  id: string;
  @ApiProperty({ example: '<first name>' })
  firstName: string;
  @ApiProperty({ example: '<last name>' })
  lastName: string;
  @ApiProperty({ type: String, nullable: true })
  title: string | null;
  @ApiProperty({ example: '<email>' })
  email: string;
  @ApiProperty({ type: [String], example: ['doctor'] })
  roles: string[];
  @ApiProperty({ example: 'active' })
  status: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastLoginAt: Date | null;
  @ApiProperty({ example: '<uuid>' })
  cursorId: string;
}

export class HospitalUserListResponse {
  @ApiProperty({ type: [HospitalUserListItem] })
  items: HospitalUserListItem[];
  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  nextCursor: string | null;
}

export class HospitalUserResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;
  @ApiProperty({ example: '<first name>' })
  firstName: string;
  @ApiProperty({ example: '<last name>' })
  lastName: string;
  @ApiProperty({ type: String, nullable: true })
  title: string | null;
  @ApiProperty({ type: String, nullable: true })
  gender: string | null;
  @ApiProperty({ type: String, nullable: true, example: '<phone>' })
  phoneNumber: string | null;
  @ApiProperty({ type: String, nullable: true })
  identityDocumentType: string | null;
  @ApiProperty({ example: 'active' })
  status: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastLoginAt: Date | null;
  @ApiProperty({ example: '<email>' })
  emailAtThisHospital: string;
  @ApiProperty({ type: [String], example: ['doctor'] })
  roles: string[];
  @ApiProperty()
  otherHospitalMembershipCount: number;
}

export class HospitalRoleResponse {
  @ApiProperty({ example: '<uuid>' })
  userId: string;
  @ApiProperty({ example: '<uuid>' })
  hospitalId: string;
  @ApiProperty({ enum: ['hospital_admin', 'hospital_staff', 'doctor'] })
  role: string;
}

export class HospitalRoleRemovalResponse extends HospitalRoleResponse {
  @ApiProperty()
  membershipEnded: boolean;
}
