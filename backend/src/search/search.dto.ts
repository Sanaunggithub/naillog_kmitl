import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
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

export class SearchDto {
  @IsString()
  @MaxLength(200)
  q = '';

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

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  excludeHidden = false;
}
