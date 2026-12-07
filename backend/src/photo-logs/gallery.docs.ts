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
