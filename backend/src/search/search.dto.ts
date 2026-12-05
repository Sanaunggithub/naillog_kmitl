import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class QuickSearchDto {
  @IsString()
  @MaxLength(200)
  q = '';

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  excludeHidden = false;
}

export class SearchFiltersDto {
  @IsString()
  @MaxLength(200)
  q = '';

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  excludeHidden = false;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  from?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  to?: string;

  @IsOptional()
  @IsIn(['left_hand', 'right_hand', 'left_foot', 'right_foot'])
  area?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  digit?: number;

  @IsOptional()
  @IsIn(['clinical', 'dermoscope'])
  mode?: string;

  @IsOptional()
  @IsUUID()
  capturedBy?: string;

  @IsOptional()
  @IsUUID()
  noteAuthor?: string;

  @IsOptional()
  @Transform(({ value }) => normalizeTagIds(value))
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID(undefined, { each: true })
  tagIds?: string[];

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  addedByMe = false;

  @IsOptional()
  @IsIn(['pending', 'valid', 'withdrawn', 'superseded'])
  consentStatus?: 'pending' | 'valid' | 'withdrawn' | 'superseded';

  @IsOptional()
  @IsIn(['relevance', 'date', 'name'])
  sort: 'relevance' | 'date' | 'name' = 'relevance';
}

function normalizeTagIds(value: unknown): unknown {
  if (value === undefined || value === null) return value;
  const values: unknown[] = Array.isArray(value) ? value : [value];
  return values.flatMap((item) =>
    typeof item === 'string' ? item.split(',') : [item],
  );
}

export class SearchDto extends SearchFiltersDto {
  @IsIn(['patients', 'logs', 'notes'])
  type!: 'patients' | 'logs' | 'notes';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class PatientSearchDto extends SearchFiltersDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
