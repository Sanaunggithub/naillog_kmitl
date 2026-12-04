import { Allow } from 'class-validator';

export class ForgotPasswordDto {
  @Allow()
  identifier: unknown;
}

export class ResetPasswordDto {
  @Allow()
  token: unknown;

  @Allow()
  newPassword: unknown;
}

export class AdminHandoffExchangeDto {
  @Allow()
  code: unknown;
}
