import { ApiProperty } from '@nestjs/swagger';

class HospitalCounts {
  @ApiProperty() hospitalAdmins: number;
  @ApiProperty() doctors: number;
  @ApiProperty() staff: number;
  @ApiProperty() patients: number;
  @ApiProperty() users: number;
  @ApiProperty() hasPublishedConsent: boolean;
}

export class SystemHospitalResponse {
  @ApiProperty({ example: '<uuid>' }) id: string;
  @ApiProperty({ example: '<hospital name>' }) nameEn: string;
  @ApiProperty({ example: '<address>' }) address: string;
  @ApiProperty({ example: '<phone>' }) phoneNumber: string;
  @ApiProperty({ enum: ['active', 'deleted'] }) status: string;
  @ApiProperty({ type: String, nullable: true, example: '<uuid>' }) deletedBy:
    string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deletedAt: Date | null;
  @ApiProperty({ type: String, nullable: true, example: '<uuid>' }) createdBy:
    string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
  @ApiProperty({ type: HospitalCounts }) counts: HospitalCounts;
}

export class SystemHospitalListResponse {
  @ApiProperty({ type: [SystemHospitalResponse] })
  items: SystemHospitalResponse[];
  @ApiProperty({ type: String, nullable: true, example: '<uuid>' }) nextCursor:
    string | null;
}

class DeletedHospitalCounts {
  @ApiProperty() users: number;
  @ApiProperty() patients: number;
}

export class DeletedHospitalResponse {
  @ApiProperty({ example: '<uuid>' }) id: string;
  @ApiProperty({ enum: ['deleted'] }) status: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deletedAt: Date | null;
  @ApiProperty({ type: DeletedHospitalCounts }) counts: DeletedHospitalCounts;
}

class AdminEmail {
  @ApiProperty({ example: '<email>' }) email: string;
  @ApiProperty() active: boolean;
}

class AdminUserHospital {
  @ApiProperty({ example: '<uuid>' }) id: string;
  @ApiProperty({ example: '<hospital name>' }) name: string;
  @ApiProperty() status: string;
  @ApiProperty() membershipStatus: string;
  @ApiProperty({ type: [String] }) roles: string[];
}

export class SystemUserResponse {
  @ApiProperty({ example: '<uuid>' }) id: string;
  @ApiProperty({ example: '<first name>' }) firstName: string;
  @ApiProperty({ example: '<last name>' }) lastName: string;
  @ApiProperty({ type: String, nullable: true }) title: string | null;
  @ApiProperty({ type: String, nullable: true }) gender: string | null;
  @ApiProperty({ type: String, nullable: true, example: '<phone>' })
  phoneNumber: string | null;
  @ApiProperty() status: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
  @ApiProperty({ type: [AdminEmail] }) emails: AdminEmail[];
  @ApiProperty() systemAdmin: boolean;
  @ApiProperty({ type: [AdminUserHospital] }) hospitals: AdminUserHospital[];
}

export class SystemUserListResponse {
  @ApiProperty({ type: [SystemUserResponse] }) items: SystemUserResponse[];
  @ApiProperty({ type: String, nullable: true, example: '<uuid>' }) nextCursor:
    string | null;
}

export class SystemAdminRoleResponse {
  @ApiProperty({ example: '<uuid>' }) userId: string;
  @ApiProperty() systemAdmin: boolean;
}

export class HospitalAdminRoleResponse {
  @ApiProperty({ example: '<uuid>' }) userId: string;
  @ApiProperty({ example: '<uuid>' }) hospitalId: string;
  @ApiProperty({ enum: ['hospital_admin'] }) role: string;
}

export class HospitalAdminRoleRemovalResponse extends HospitalAdminRoleResponse {
  @ApiProperty() membershipEnded: boolean;
}

export class SystemUserStatusResponse {
  @ApiProperty({ example: '<uuid>' }) userId: string;
  @ApiProperty({ enum: ['active', 'disabled'] }) status: string;
}
