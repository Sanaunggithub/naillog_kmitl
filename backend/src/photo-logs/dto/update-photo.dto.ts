import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

const AREAS = ['left_hand', 'right_hand', 'left_foot', 'right_foot'];
const MODES = ['clinical', 'dermoscope'];

export class UpdatePhotoDto {
  @ValidateIf((_input, value) => value !== undefined)
  @IsIn(AREAS)
  area?: string;

  @ValidateIf((_input, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(5)
  digit?: number;

  @ValidateIf((_input, value) => value !== undefined)
  @IsIn(MODES)
  mode?: string;

  @IsOptional()
  @IsObject()
  cropSettings?: Record<string, unknown> | null;

  @ValidateIf((_input, value) => value !== undefined)
  @IsInt()
  @Min(-32768)
  @Max(32767)
  rotationDegrees?: number;
}
