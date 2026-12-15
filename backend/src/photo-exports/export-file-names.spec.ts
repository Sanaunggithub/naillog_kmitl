import {
  buildExportEntries,
  exportRootName,
  patientFolderName,
  type ExportPhotoInput,
} from './export-file-names';

const patient = {
  id: '00000000-0000-4000-8000-000000000001',
  patientHn: 'HN-204871',
  firstName: 'Somchai',
  lastName: 'Ruangrit',
};
// 2026-09-03 10:40 in Asia/Bangkok.
const logStart = new Date('2026-09-03T03:40:00Z');

function photo(
  id: string,
  overrides: Partial<ExportPhotoInput> = {},
): ExportPhotoInput {
  return {
    photoId: `00000000-0000-4000-8000-00000000010${id}`,
    objectKey: `hospitals/h/patients/p/photos/${id}/original.jpg`,
    contentType: 'image/jpeg',
    area: 'right_hand',
    digit: 1,
    mode: 'dermoscope',
    takenAt: new Date(logStart.getTime() + Number(id) * 1000),
    log: { id: 'log-1', capturedAt: logStart },
    patient,
    ...overrides,
  };
}

describe('photo export file names', () => {
  const generatedAt = new Date('2026-12-10T05:00:00Z');

  it('names the root folder by the Bangkok export date', () => {
    expect(exportRootName(new Date('2026-12-09T18:30:00Z'))).toBe(
      'Naillog_export_2026-12-10',
    );
  });

  it('builds the agreed folder layout and file names', () => {
    const entries = buildExportEntries(generatedAt, [
      photo('1'),
      photo('2', { mode: 'clinical' }),
      photo('3', { mode: 'clinical', area: 'left_foot' }),
    ]);
    expect(entries.map(({ path }) => path)).toEqual([
      'Naillog_export_2026-12-10/HN-204871_Ruangrit_Somchai/2026-09-03_1040/HN-204871_2026-09-03_RH-D1_DERM_001.jpg',
      'Naillog_export_2026-12-10/HN-204871_Ruangrit_Somchai/2026-09-03_1040/HN-204871_2026-09-03_RH-D1_CLIN_001.jpg',
      'Naillog_export_2026-12-10/HN-204871_Ruangrit_Somchai/2026-09-03_1040/HN-204871_2026-09-03_LF-D1_CLIN_001.jpg',
    ]);
  });

  it('numbers repeat shots of one digit and mode in the order taken', () => {
    const entries = buildExportEntries(generatedAt, [
      photo('3'),
      photo('1'),
      photo('2', { contentType: 'image/png', objectKey: 'x/original.png' }),
    ]);
    expect(entries.map(({ path }) => path.split('/').at(-1))).toEqual([
      'HN-204871_2026-09-03_RH-D1_DERM_001.jpg',
      'HN-204871_2026-09-03_RH-D1_DERM_002.png',
      'HN-204871_2026-09-03_RH-D1_DERM_003.jpg',
    ]);
  });

  it('keeps two logs starting in the same minute in separate folders', () => {
    const entries = buildExportEntries(generatedAt, [
      photo('1'),
      photo('2', {
        log: { id: 'log-2', capturedAt: new Date(logStart.getTime() + 5000) },
      }),
    ]);
    const folders = entries.map(({ path }) => path.split('/')[2]);
    expect(folders).toEqual(['2026-09-03_1040', '2026-09-03_1040_2']);
    expect(new Set(entries.map(({ path }) => path)).size).toBe(2);
  });

  it('uses the edited copy extension when no content type is given', () => {
    const [entry] = buildExportEntries(generatedAt, [
      photo('1', {
        contentType: null,
        objectKey: 'hospitals/h/photos/1/display-abc.jpeg',
      }),
    ]);
    expect(entry.path.endsWith('_001.jpg')).toBe(true);
  });

  it('keeps Thai names and strips path characters', () => {
    expect(
      patientFolderName({
        ...patient,
        patientHn: 'HN/../1',
        firstName: 'สมชาย',
        lastName: 'เรือง/ฤทธิ์',
      }),
    ).toBe('HN-1_เรือง-ฤทธิ์_สมชาย');
  });
});
