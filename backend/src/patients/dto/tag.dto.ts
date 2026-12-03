import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateTagDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  name!: string;

  @IsIn(['orange', 'red', 'yellow', 'green', 'teal', 'blue', 'purple', 'grey'])
  color!:
    'orange' | 'red' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'grey';
}

export class UpdateTagDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  name?: string;

  @IsOptional()
  @IsIn(['orange', 'red', 'yellow', 'green', 'teal', 'blue', 'purple', 'grey'])
  color?:
    'orange' | 'red' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'grey';
}

export class ReplacePatientTagsDto {
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds!: string[];
}
