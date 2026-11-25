import {
  IsBase64,
  IsIn,
  IsNotEmpty,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class ObtainConsentDto {
  @IsIn(['th', 'en'])
  language!: 'th' | 'en';

  @IsBase64()
  @MaxLength(700000)
  signatureImage!: string;

  @IsNotEmpty()
  @MaxLength(120)
  signerName!: string;

  @IsIn(['patient', 'legal_representative'])
  signerRole!: 'patient' | 'legal_representative';

  @ValidateIf(
    (consent: ObtainConsentDto) =>
      consent.signerRole === 'legal_representative' ||
      consent.relationship !== undefined,
  )
  @IsNotEmpty()
  @MaxLength(80)
  relationship?: string;
}
