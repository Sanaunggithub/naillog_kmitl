/**
 * Human-readable photo file names, used for downloads and ZIP exports:
 *
 *   {HN}_{Area}-D{digit}_{Mode}_{yyyyMMdd-HHmmss}_{photo id prefix}.{ext}
 *   HN-000123_LH-D5_Clinical_20261212-153842_d1b7cbd3.jpg
 *
 * - Area: LH/RH/LF/RF = left/right hand/foot; D1–D5 with 1 = thumb or big toe.
 * - Time: when the photo was taken, in Asia/Bangkok (BR-16), so files sort by date.
 * - The short photo id keeps names unique for repeat shots of the same digit.
 *
 * The name is stored in photos.file_name and kept in step with the HN, area,
 * digit and mode by every write (lockedPatientHn below). Storage keys stay
 * ID-based, so a corrected HN never moves files. Backups name files with it.
 */

const AREA_CODES: Record<string, string> = {
  left_hand: 'LH',
  right_hand: 'RH',
  left_foot: 'LF',
  right_foot: 'RF',
};

const MODE_LABELS: Record<string, string> = {
  clinical: 'Clinical',
  dermoscope: 'Dermoscope',
};

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

/** Keeps a name part to ASCII letters, digits and hyphens (safe in headers and ZIPs). */
export function safePart(value: string, fallback: string): string {
  return (
    value
      .normalize('NFKD')
      .replace(/[^A-Za-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || fallback
  );
}

export function photoExtension(
  contentType: string | null,
  objectKey: string,
): string {
  const known = contentType ? EXTENSIONS[contentType.toLowerCase()] : undefined;
  if (known) return known;
  const extension = objectKey.split('.').at(-1)?.toLowerCase();
  return extension && /^(jpe?g|png|webp|heic|heif)$/.test(extension)
    ? extension
    : 'bin';
}

export function formatBangkokFilenameDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}${part('month')}${part('day')}-${part('hour')}${part('minute')}${part('second')}`;
}

export function photoFileName(photo: {
  id: string;
  patientHn: string;
  area: string;
  digit: number;
  mode: string;
  takenAt: Date;
  extension: string;
}): string {
  const area = AREA_CODES[photo.area] ?? safePart(photo.area, 'Area');
  const mode = MODE_LABELS[photo.mode] ?? safePart(photo.mode, 'Photo');
  return [
    safePart(photo.patientHn, 'HN'),
    `${area}-D${photo.digit}`,
    mode,
    formatBangkokFilenameDate(photo.takenAt),
    photo.id.replace(/-/g, '').slice(0, 8),
  ]
    .join('_')
    .concat(`.${safePart(photo.extension, 'bin').toLowerCase()}`);
}

/**
 * The patient's HN, read with a share lock so a concurrent HN change waits for
 * this transaction (and this one waits for it): a photo's stored file name
 * can then never keep an old HN.
 */
export async function lockedPatientHn(
  tx: {
    $queryRaw<T>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
  },
  hospitalId: string,
  patientId: string,
): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ patient_hn: string }>>`
    SELECT patient_hn FROM patients
    WHERE hospital_id = ${hospitalId}::uuid AND id = ${patientId}::uuid
    FOR SHARE
  `;
  if (!rows[0]) throw new Error('Patient not found.');
  return rows[0].patient_hn;
}
