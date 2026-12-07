import { ApiProperty } from '@nestjs/swagger';

class SearchPatient {
  @ApiProperty({ example: '<uuid>' }) id: string;
  @ApiProperty({ example: '<patient name>' }) name: string;
  @ApiProperty({ example: '<hospital number>' }) hn: string;
}

class SearchExcerptSegment {
  @ApiProperty({ example: '<matching text>' }) text: string;
  @ApiProperty() match: boolean;
}

export class SearchResult {
  @ApiProperty({ enum: ['patient', 'log', 'note'] }) type: string;
  @ApiProperty({ type: SearchPatient }) patient: SearchPatient;
  @ApiProperty({ type: [String] }) matchedFields: string[];
  @ApiProperty({ example: '<uuid>' }) patientId: string;
  @ApiProperty({ type: String, nullable: true, example: '<uuid>' }) logId:
    string | null;
  @ApiProperty({ type: String, nullable: true, example: '<uuid>' }) noteId:
    string | null;
  @ApiProperty() hidden: boolean;
  @ApiProperty({ type: [SearchExcerptSegment] })
  excerpt: SearchExcerptSegment[];
}

export class SearchPageResponse {
  @ApiProperty({ type: [SearchResult] }) items: SearchResult[];
  @ApiProperty({ type: String, nullable: true }) nextCursor: string | null;
}

export class QuickSearchResponse {
  @ApiProperty({ type: [SearchResult] }) patients: SearchResult[];
  @ApiProperty({ type: [SearchResult] }) photoLogs: SearchResult[];
  @ApiProperty({ type: [SearchResult] }) notes: SearchResult[];
}

export class PatientSearchResponse {
  @ApiProperty({ type: [SearchResult] }) photoLogs: SearchResult[];
  @ApiProperty({ type: [SearchResult] }) notes: SearchResult[];
}
