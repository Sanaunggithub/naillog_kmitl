import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class DiagnosisSuggestionsQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  limit!: number;
}
