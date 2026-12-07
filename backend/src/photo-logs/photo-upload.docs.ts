import { ApiProperty } from '@nestjs/swagger';

export class UploadedPhotoResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<uuid>' })
  photoLogId: string;

  @ApiProperty({ enum: ['left_hand', 'right_hand', 'left_foot', 'right_foot'] })
  area: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  digit: number;

  @ApiProperty({ enum: ['clinical', 'dermoscope'] })
  mode: string;

  @ApiProperty({ type: String, format: 'date-time' })
  takenAt: Date;

  @ApiProperty({ enum: ['camera', 'gallery'] })
  source: string;

  @ApiProperty({ example: '<uuid>' })
  capturedBy: string;

  @ApiProperty({ example: 'doctor' })
  capturedByRole: string;

  @ApiProperty({ type: String, nullable: true })
  deviceType: string | null;

  @ApiProperty({ type: String, nullable: true })
  contentType: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Size in bytes as a decimal string.',
  })
  fileSizeBytes: string | null;

  @ApiProperty({ type: Number, nullable: true })
  originalWidthPixels: number | null;

  @ApiProperty({ type: Number, nullable: true })
  originalHeightPixels: number | null;

  @ApiProperty({ type: Number })
  rotationDegrees: number;

  @ApiProperty({
    description: 'Presigned URL; expires after five minutes.',
    example: '<presigned-url>',
  })
  originalUrl: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Presigned URL; expires after five minutes.',
    example: '<presigned-url>',
  })
  thumbnailUrl: string | null;

  @ApiProperty()
  thumbnailAvailable: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'HEIC_THUMBNAIL_UNAVAILABLE',
  })
  thumbnailWarning: string | null;
}
