import { ApiProperty } from '@nestjs/swagger';

export class PatientPhotoUploadResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  uploadedAt: Date;

  @ApiProperty()
  isCurrent: boolean;

  @ApiProperty({ type: String, nullable: true })
  contentType: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Size in bytes as a decimal string.',
  })
  fileSizeBytes: string | null;

  @ApiProperty({ type: Number, nullable: true })
  widthPixels: number | null;

  @ApiProperty({ type: Number, nullable: true })
  heightPixels: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Presigned URL; expires after five minutes.',
    example: '<presigned-url>',
  })
  thumbnailUrl: string | null;
}

class PatientPhotoUploader {
  @ApiProperty({ example: 'Doctor Name' })
  name: string;
}

export class PatientPhotoHistoryResponse extends PatientPhotoUploadResponse {
  @ApiProperty({ type: PatientPhotoUploader })
  uploader: PatientPhotoUploader;
}
