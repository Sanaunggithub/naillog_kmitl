import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsUUID,
} from 'class-validator';

const MAX_SELECTION_IDS = 500;

function splitIds(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (!Array.isArray(value)) return value;
  const parsed: unknown[] = [];
  const values: unknown[] = value;
  for (const entry of values) {
    if (typeof entry === 'string') {
      parsed.push(
        ...entry
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      );
    } else {
      parsed.push(entry);
    }
  }
  return parsed;
}

export class PatientPhotosZipQueryDto {
  @IsOptional()
  @Transform(({ value }) => splitIds(value))
  @IsArray()
  @ArrayMaxSize(MAX_SELECTION_IDS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  photoIds?: string[];

  @IsOptional()
  @Transform(({ value }) => splitIds(value))
  @IsArray()
  @ArrayMaxSize(MAX_SELECTION_IDS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  logIds?: string[];
}
