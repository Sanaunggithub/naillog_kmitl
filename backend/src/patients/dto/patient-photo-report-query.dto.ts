import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { PatientReportQueryDto } from './patient-report-query.dto';

const AREAS = ['left_hand', 'right_hand', 'left_foot', 'right_foot'];
const MODES = ['clinical', 'dermoscope'];
const MAX_FILTER_VALUES = 50;

function parseDigits(value: unknown): unknown {
  const values = splitValues(value);
  if (!Array.isArray(values)) return values;
  const parsedValues: unknown[] = values;
  return parsedValues.map((entry) =>
    typeof entry === 'string' && entry.trim() ? Number(entry) : entry,
  );
}

function splitValues(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (!Array.isArray(value)) return value;

  const parsedValues: unknown[] = [];
  const values: unknown[] = value;
  for (const entry of values) {
    if (typeof entry === 'string') {
      parsedValues.push(
        ...entry
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      );
    } else {
      parsedValues.push(entry);
    }
  }
  return parsedValues;
}

export class PatientPhotoReportQueryDto extends PatientReportQueryDto {
  @IsOptional()
  @Transform(({ value }) => splitValues(value))
  @IsArray()
  @ArrayMaxSize(MAX_FILTER_VALUES)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  logIds?: string[];

  @IsOptional()
  @Transform(({ value }) => splitValues(value))
  @IsArray()
  @ArrayMaxSize(AREAS.length)
  @ArrayUnique()
  @IsIn(AREAS, { each: true })
  areas?: string[];

  @IsOptional()
  @Transform(({ value }) => parseDigits(value))
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(5, { each: true })
  digits?: number[];

  @IsOptional()
  @Transform(({ value }) => splitValues(value))
  @IsArray()
  @ArrayMaxSize(MODES.length)
  @ArrayUnique()
  @IsIn(MODES, { each: true })
  modes?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn([1, 2, 4, 6])
  photosPerPage = 4;
}

export class PatientPhotoComparisonQueryDto extends PatientReportQueryDto {
  @Transform(({ value }) => splitValues(value))
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  photoIds!: string[];
}
