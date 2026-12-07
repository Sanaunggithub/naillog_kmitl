import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ErrorResponse {
  @ApiProperty({ example: 400 })
  statusCode: number;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Bad Request',
  })
  message: string | string[];

  @ApiProperty({ example: 'Bad Request' })
  error: string;

  @ApiPropertyOptional({ example: 'TAG_NAME_EXISTS' })
  code?: string;
}

export class CursorPaginationResponse {
  @ApiProperty({ type: 'array', items: { type: 'object' } })
  items: object[];

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  nextCursor: string | null;
}
