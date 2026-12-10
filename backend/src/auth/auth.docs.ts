import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AuthSuccessResponse {
  @ApiProperty({ example: true })
  success: boolean;
}

export class ForgotPasswordResponse {
  @ApiProperty({
    example:
      'If an account matches the identifier, password reset instructions will be sent.',
  })
  message: string;
}

export class AdminHandoffResponse {
  @ApiProperty({ example: '<handoff-url>' })
  handoffUrl: string;
}

class AuthHospital {
  @ApiProperty({ example: '<uuid>' }) id: string;
  @ApiProperty({ example: '<hospital name>' }) name: string;
}

class EligibleAuthHospital extends AuthHospital {
  @ApiProperty({ type: [String], example: ['doctor'] }) roles: string[];
}

class LoginChoiceHospital extends EligibleAuthHospital {
  @ApiProperty({ example: '<hospital address>' }) address: string;
}

export class LoginChoiceResponse {
  @ApiProperty({ enum: [true] }) requiresHospitalChoice: boolean;
  @ApiProperty({ example: '<login-ticket>' }) loginTicket: string;
  @ApiProperty({ type: [LoginChoiceHospital] })
  hospitals: LoginChoiceHospital[];
}

export class LoginHospitalResponse {
  @ApiProperty({ enum: [false] }) requiresHospitalChoice: boolean;
  @ApiProperty({ type: AuthHospital }) hospital: AuthHospital;
  @ApiProperty({ example: 'doctor' }) role: string;
}

export class SystemLoginResponse {
  @ApiProperty({ enum: [false] }) requiresHospitalChoice: boolean;
}

class AuthUser {
  @ApiProperty({ example: '<uuid>' }) id: string;
  @ApiProperty({ example: '<first name>' }) firstName: string;
  @ApiProperty({ example: '<last name>' }) lastName: string;
  @ApiProperty({ type: String, nullable: true }) title: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Included for system-administrator sessions.',
  })
  email?: string | null;
}

export class AuthMeResponse {
  @ApiProperty({ type: AuthUser }) user: AuthUser;
  @ApiProperty({ enum: ['app', 'hospital_admin_web', 'system_admin_web'] })
  interface: string;
  @ApiProperty({ type: AuthHospital, nullable: true })
  hospital: AuthHospital | null;
  @ApiProperty({ example: 'doctor' }) role: string;
  @ApiProperty({ type: [EligibleAuthHospital] })
  hospitals: EligibleAuthHospital[];
}
