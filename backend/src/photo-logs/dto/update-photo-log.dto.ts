import { IsDateString } from 'class-validator';

export class UpdatePhotoLogDto {
  @IsDateString()
  capturedAt!: string;
}
