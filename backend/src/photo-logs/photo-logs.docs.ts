import { ApiProperty } from '@nestjs/swagger';

class LogUser {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<first name>' })
  firstName: string;

  @ApiProperty({ example: '<last name>' })
  lastName: string;
}

class NamedLogUser extends LogUser {
  @ApiProperty({ type: String, nullable: true })
  title: string | null;
}

class EditedLogUser extends NamedLogUser {
  @ApiProperty({ example: 'doctor' })
  role: string;
}

class PhotoLogListItem {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  capturedAt: Date;

  @ApiProperty({ type: LogUser })
  capturedBy: LogUser;

  @ApiProperty()
  clinicalPhotoCount: number;

  @ApiProperty()
  dermoscopePhotoCount: number;

  @ApiProperty({ type: [String] })
  areas: string[];

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  latestNoteStartedAt: Date | null;
}

export class PhotoLogListResponse {
  @ApiProperty({ type: [PhotoLogListItem] })
  items: PhotoLogListItem[];

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  nextCursor: string | null;

  @ApiProperty()
  totalLogs: number;

  @ApiProperty()
  totalPhotos: number;
}

class PhotoLogNote {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<note>' })
  text: string;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  photoId: string | null;

  @ApiProperty({ type: NamedLogUser })
  author: NamedLogUser;

  @ApiProperty({ example: 'doctor' })
  role: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: EditedLogUser, nullable: true })
  editedBy: EditedLogUser | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  editedAt: Date | null;
}

export class PhotoLogDetailResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<uuid>' })
  patientId: string;

  @ApiProperty({ type: String, format: 'date-time' })
  capturedAt: Date;

  @ApiProperty({ type: LogUser })
  capturedBy: LogUser;

  @ApiProperty()
  clinicalPhotoCount: number;

  @ApiProperty()
  dermoscopePhotoCount: number;

  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } })
  countsByMode: Record<string, number>;

  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } })
  countsByArea: Record<string, number>;

  @ApiProperty({ type: [PhotoLogNote] })
  notes: PhotoLogNote[];
}

export class PhotoLogChangeResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  capturedAt: Date;
}

export class PhotoLogDeleteResponse {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty()
  photosHidden: number;

  @ApiProperty()
  notesHidden: number;
}

export class CreatedNoteResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<uuid>' })
  hospitalId: string;

  @ApiProperty({ example: '<uuid>' })
  photoLogId: string;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  photoId: string | null;

  @ApiProperty({ example: '<uuid>' })
  authorId: string;

  @ApiProperty({ example: 'doctor' })
  authorRole: string;

  @ApiProperty({ example: '<note>' })
  currentText: string;

  @ApiProperty({ example: 'active' })
  status: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  @ApiProperty({ type: String, nullable: true, example: '<uuid>' })
  deletedBy: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deletedAt: Date | null;
}

export class NoteChangeResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<note>' })
  text: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class RestoredNoteResponse {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<note>' })
  text: string;
}

class NoteVersion {
  @ApiProperty()
  versionNumber: number;

  @ApiProperty({ example: '<previous note>' })
  text: string;

  @ApiProperty({ type: EditedLogUser })
  editedBy: EditedLogUser;

  @ApiProperty({ type: String, format: 'date-time' })
  editedAt: Date;
}

export class NoteVersionsResponse {
  @ApiProperty({ type: [NoteVersion] })
  items: NoteVersion[];
}

class DeletedItemBase {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: '<uuid>' })
  photoLogId: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deletedAt: Date | null;

  @ApiProperty({ type: NamedLogUser, nullable: true })
  deletedBy: NamedLogUser | null;

  @ApiProperty({ type: String, nullable: true })
  reason: string | null;
}

export class DeletedPhotoLog extends DeletedItemBase {
  @ApiProperty({ enum: ['photo_log'] })
  itemType: string;

  @ApiProperty({ type: String, format: 'date-time' })
  capturedAt: Date;
}

export class DeletedPhoto extends DeletedItemBase {
  @ApiProperty({ enum: ['photo'] })
  itemType: string;

  @ApiProperty()
  area: string;

  @ApiProperty()
  digit: number;

  @ApiProperty()
  mode: string;
}

export class DeletedNote extends DeletedItemBase {
  @ApiProperty({ enum: ['note'] })
  itemType: string;

  @ApiProperty({ example: '<note>' })
  text: string;
}
