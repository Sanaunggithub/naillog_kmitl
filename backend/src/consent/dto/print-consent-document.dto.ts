import { IsIn } from 'class-validator';

export class PrintConsentDocumentDto {
  @IsIn(['print', 'pdf'])
  format!: 'print' | 'pdf';
}
