import { ApiProperty } from '@nestjs/swagger';

class CalendarDate {
  @ApiProperty({ example: '2026-12-01' })
  date: string;

  @ApiProperty({ example: 2 })
  logCount: number;
}

export class CalendarMonthResponse {
  @ApiProperty({ example: '2026-12' })
  month: string;

  @ApiProperty({ example: 'Asia/Bangkok' })
  timeZone: string;

  @ApiProperty({ type: [CalendarDate] })
  dates: CalendarDate[];
}

class CalendarPatientTag {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: 'Follow-up' })
  name: string;

  @ApiProperty({ example: 'orange' })
  color: string;
}

class CalendarPatient {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: 'Patient Name' })
  name: string;

  @ApiProperty({ example: 'HN001' })
  patientHn: string;

  @ApiProperty({
    type: [CalendarPatientTag],
    description: "The current user's personal tags for this patient.",
  })
  tags: CalendarPatientTag[];
}

class CalendarCapturer {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ example: 'Doctor Name' })
  name: string;

  @ApiProperty({ example: 'doctor' })
  role: string;
}

class CalendarLog {
  @ApiProperty({ example: '<uuid>' })
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  capturedAt: Date;

  @ApiProperty({ type: CalendarPatient })
  patient: CalendarPatient;

  @ApiProperty({ type: CalendarCapturer })
  capturedBy: CalendarCapturer;

  @ApiProperty({ example: 2 })
  photoCount: number;
}

export class CalendarDayResponse {
  @ApiProperty({ example: '2026-12-01' })
  date: string;

  @ApiProperty({ example: 'Asia/Bangkok' })
  timeZone: string;

  @ApiProperty({ type: [CalendarLog] })
  items: CalendarLog[];
}
