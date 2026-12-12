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
    description:
      'Presigned URL of the photo with the saved crop and rotation applied (the original when unedited); expires after five minutes.',
    example: '<presigned-url>',
  })
  displayUrl: string;

  @ApiProperty({
    description:
      'Readable download name: HN_Area-Digit_Mode_yyyyMMdd-HHmmss (Bangkok)_id, e.g. HN-000123_LH-D5_Clinical_20261212-153842_d1b7cbd3.jpg. The photo URLs use it for Save as.',
    example: 'HN-000123_LH-D5_Clinical_20261212-153842_d1b7cbd3.jpg',
  })
  fileName: string;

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
