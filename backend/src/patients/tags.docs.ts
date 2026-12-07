import { ApiProperty } from '@nestjs/swagger';

export class TagResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: 'Follow-up' })
  tagName: string;

  @ApiProperty({ example: 'blue' })
  color: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class TagDeleteResponse {
  @ApiProperty({ example: true })
  success: boolean;
}
