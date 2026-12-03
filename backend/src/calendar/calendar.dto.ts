import { Transform } from 'class-transformer';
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
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  month!: string;

  @IsOptional()
  @IsIn(['mine', 'all'])
  scope: 'mine' | 'all' = 'all';

  @IsOptional()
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
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  showHidden = false;
}

export class CalendarDayQueryDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @IsOptional()
  @IsIn(['mine', 'all'])
  scope: 'mine' | 'all' = 'all';

  @IsOptional()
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
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  showHidden = false;
}
