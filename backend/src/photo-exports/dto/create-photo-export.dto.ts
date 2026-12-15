import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';

export const EXPORT_AREAS = [
  'left_hand',
  'right_hand',
  'left_foot',
  'right_foot',
] as const;
export const EXPORT_MODES = ['clinical', 'dermoscope'] as const;
export const EXPORT_VERSIONS = ['original', 'edited'] as const;
export const MAX_EXPORT_PATIENTS = 100;

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export class CreatePhotoExportDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: MAX_EXPORT_PATIENTS,
    description: 'Patients of the current hospital (BR-02).',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_EXPORT_PATIENTS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  patientIds!: string[];

  @ApiProperty({
    example: '2026-09-01',
    description: 'First day, Asia/Bangkok, inclusive.',
  })
  @Matches(DATE, { message: 'from must be a date (YYYY-MM-DD)' })
  from!: string;

  @ApiProperty({
    example: '2026-10-31',
    description: 'Last day, Asia/Bangkok, inclusive.',
  })
  @Matches(DATE, { message: 'to must be a date (YYYY-MM-DD)' })
  to!: string;

  @ApiPropertyOptional({ enum: EXPORT_AREAS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(EXPORT_AREAS, { each: true })
  areas?: Array<(typeof EXPORT_AREAS)[number]>;

  @ApiPropertyOptional({ type: [Number], minimum: 1, maximum: 5 })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(5, { each: true })
  digits?: number[];

  @ApiPropertyOptional({ enum: EXPORT_MODES, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(EXPORT_MODES, { each: true })
  modes?: Array<(typeof EXPORT_MODES)[number]>;

  @ApiPropertyOptional({
    enum: EXPORT_VERSIONS,
    default: 'original',
    description:
      'original: the untouched upload. edited: the saved crop/rotation copy, or the original when the photo was never edited.',
  })
  @IsOptional()
  @IsIn(EXPORT_VERSIONS)
  version?: (typeof EXPORT_VERSIONS)[number];
}
