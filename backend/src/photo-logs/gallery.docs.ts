import { ApiProperty } from '@nestjs/swagger';

class GalleryCapturer {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<first name>' })
  firstName: string;

  @ApiProperty({ example: '<last name>' })
  lastName: string;
}

class GalleryPhoto {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ enum: ['left_hand', 'right_hand', 'left_foot', 'right_foot'] })
  area: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  digit: number;

  @ApiProperty({ enum: ['clinical', 'dermoscope'] })
  mode: string;

  @ApiProperty({ type: String, format: 'date-time' })
  takenAt: Date;

  @ApiProperty({ type: GalleryCapturer })
  capturedBy: GalleryCapturer;

  @ApiProperty({
    example: '<presigned-url>',
    description: 'Expires after five minutes.',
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
    example: '<presigned-url>',
    description: 'Expires after five minutes.',
  })
  thumbnailUrl: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'HEIC_THUMBNAIL_UNAVAILABLE',
  })
  thumbnailWarning: string | null;
}

class GalleryGroup {
  @ApiProperty({ example: '<uuid>' })
  photoLogId: string;

  @ApiProperty({ type: String, format: 'date-time' })
  capturedAt: Date;

  @ApiProperty({ type: [GalleryPhoto] })
  photos: GalleryPhoto[];
}

export class GalleryResponse {
  @ApiProperty({ type: [GalleryGroup] })
  groups: GalleryGroup[];
}
