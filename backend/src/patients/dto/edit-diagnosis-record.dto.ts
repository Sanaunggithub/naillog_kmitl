import { Transform, Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class EditDiagnosisRecordDto {
  @ApiProperty({ maxLength: 100 })
  @Transform(({ value }): string | undefined =>
    typeof value === 'string' ? value.trim() : undefined,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  label!: string;

  @ApiProperty({ minimum: 1, format: 'int32' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}
