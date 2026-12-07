import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';

export class CalendarQueryDto {
  @ApiProperty({ example: '2026-12', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' })
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  month!: string;

  @IsOptional()
  @ApiPropertyOptional({ enum: ['mine', 'all'], default: 'all' })
  @IsIn(['mine', 'all'])
  scope: 'mine' | 'all' = 'all';

  @IsOptional()
  @ApiPropertyOptional({ type: [String], format: 'uuid', default: [] })
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return (value as unknown[]).flatMap((item) => String(item).split(','));
    }
    return typeof value === 'string' ? value.split(',') : [];
  })
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds: string[] = [];

  @IsOptional()
  @ApiPropertyOptional({ type: Boolean, default: false })
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  showHidden = false;
}

export class CalendarDayQueryDto {
  @ApiProperty({ example: '2026-12-01', pattern: '^\\d{4}-\\d{2}-\\d{2}$' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @IsOptional()
  @ApiPropertyOptional({ enum: ['mine', 'all'], default: 'all' })
  @IsIn(['mine', 'all'])
  scope: 'mine' | 'all' = 'all';

  @IsOptional()
  @ApiPropertyOptional({ type: [String], format: 'uuid', default: [] })
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return (value as unknown[]).flatMap((item) => String(item).split(','));
    }
    return typeof value === 'string' ? value.split(',') : [];
  })
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds: string[] = [];

  @IsOptional()
  @ApiPropertyOptional({ type: Boolean, default: false })
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  showHidden = false;
}
