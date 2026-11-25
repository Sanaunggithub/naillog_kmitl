import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class WithdrawConsentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}
