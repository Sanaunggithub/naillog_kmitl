/**
 * Folder layout and file names for hospital-admin photo exports:
 *
 *   Naillog_export_2026-12-10/
 *     HN-204871_Ruangrit_Somchai/            {HN}_{last name}_{first name}
 *       2026-09-03_1040/                     photo log start, Asia/Bangkok
 *         HN-204871_2026-09-03_RH-D1_DERM_001.jpg
 *         HN-204871_2026-09-03_RH-D1_CLIN_001.jpg
 *
 * File: {HN}_{date taken}_{area}-D{digit}_{CLIN|DERM}_{running number}.{ext}.
 * The running number counts repeat shots of the same digit and mode on the
 * same day inside one log folder, in the order they were taken, so every
 * name in the archive is unique. All dates use Asia/Bangkok (BR-16).
 */
import { photoExtension, safePart } from '../media/photo-file-name';

const TIME_ZONE = 'Asia/Bangkok';

const AREA_CODES: Record<string, string> = {
  left_hand: 'LH',
  right_hand: 'RH',
  left_foot: 'LF',
  right_foot: 'RF',
};

const MODE_CODES: Record<string, string> = {
  clinical: 'CLIN',
  dermoscope: 'DERM',
};

export interface ExportPhotoInput {
  photoId: string;
  objectKey: string;
  /** Content type of objectKey; null when unknown (the key's extension is used). */
  contentType: string | null;
  area: string;
  digit: number;
  mode: string;
  takenAt: Date;
  log: { id: string; capturedAt: Date };
  patient: {
    id: string;
    patientHn: string;
    firstName: string;
    lastName: string;
  };
}

export interface ExportEntry extends ExportPhotoInput {
  /** Full path inside the ZIP, root folder included. */
  path: string;
}

export function bangkokParts(date: Date): {
  date: string;
  time: string;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}${part('minute')}`,
  };
}

export function exportRootName(generatedAt: Date): string {
  return `Naillog_export_${bangkokParts(generatedAt).date}`;
}

/**
 * Keeps letters of any script (Thai names stay readable), digits and hyphens.
 * ZIP entries are written with the UTF-8 name flag.
 */
function namePart(value: string, fallback: string): string {
  return (
    value
      .normalize('NFC')
      .replace(/[^\p{L}\p{M}\p{N}-]+/gu, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || fallback
  );
}

export function patientFolderName(patient: ExportPhotoInput['patient']) {
  return [
    safePart(patient.patientHn, 'HN'),
    namePart(patient.lastName, 'Patient'),
    namePart(patient.firstName, 'Patient'),
  ].join('_');
}

function extensionFor(photo: ExportPhotoInput): string {
  const extension = photoExtension(photo.contentType, photo.objectKey);
  return extension === 'jpeg' ? 'jpg' : extension;
}

/**
 * Builds every archive path. Photos are sorted by patient HN, log time, time
 * taken and id so the same selection always gives the same names.
 */
export function buildExportEntries(
  generatedAt: Date,
  photos: ExportPhotoInput[],
): ExportEntry[] {
  const root = exportRootName(generatedAt);
  const sorted = [...photos].sort(
    (a, b) =>
      a.patient.patientHn.localeCompare(b.patient.patientHn) ||
      a.patient.id.localeCompare(b.patient.id) ||
      a.log.capturedAt.getTime() - b.log.capturedAt.getTime() ||
      a.log.id.localeCompare(b.log.id) ||
      a.takenAt.getTime() - b.takenAt.getTime() ||
      a.photoId.localeCompare(b.photoId),
  );

  // Two logs of one patient that start in the same minute get "_2", "_3"...
  const logFolders = new Map<string, string>();
  const usedLogFolders = new Set<string>();
  const counters = new Map<string, number>();

  return sorted.map((photo) => {
    const patientFolder = patientFolderName(photo.patient);
    let logFolder = logFolders.get(photo.log.id);
    if (!logFolder) {
      const { date, time } = bangkokParts(photo.log.capturedAt);
      const base = `${patientFolder}/${date}_${time}`;
      logFolder = base;
      for (let n = 2; usedLogFolders.has(logFolder); n += 1) {
        logFolder = `${base}_${n}`;
      }
      usedLogFolders.add(logFolder);
      logFolders.set(photo.log.id, logFolder);
    }

    const area = AREA_CODES[photo.area] ?? safePart(photo.area, 'AREA');
    const mode =
      MODE_CODES[photo.mode] ?? safePart(photo.mode, 'IMG').toUpperCase();
    const stem = [
      safePart(photo.patient.patientHn, 'HN'),
      bangkokParts(photo.takenAt).date,
      `${area}-D${photo.digit}`,
      mode,
    ].join('_');
    const counterKey = `${logFolder}/${stem}`;
    const running = (counters.get(counterKey) ?? 0) + 1;
    counters.set(counterKey, running);

    return {
      ...photo,
      path: `${root}/${logFolder}/${stem}_${String(running).padStart(3, '0')}.${extensionFor(photo)}`,
    };
  });
}
