import { createHash } from 'node:crypto';
import {
  formatBangkokFilenameDate,
  photoExtension,
  photoFileName,
  safePart,
} from '../media/photo-file-name';

/**
 * Readable paths for the files under a backup's objects/ folder. Storage keys
 * are IDs; in the backup every file is named for people instead, readable part
 * first and a short unique id last:
 *
 *   objects/Naillog-Hospital-A/000001-69/
 *     000001-69_LH-D5_Clinical_20261212-153842_d1b7cbd3.jpg
 *     000001-69_LH-D5_Clinical_20261212-153842_d1b7cbd3_thumbnail.jpg
 *     000001-69_consent-signature_20261212-150000_9d4d3658.png
 *     000001-69_profile_20261212-150500_2b7c0e11.jpg
 *     deleted/...                    soft-deleted photos (BR-07)
 *   objects/Naillog-Hospital-A/000002-69_deleted/...   soft-deleted patient
 *   objects/_other/consent-signature_3f2a1b9c.png       file of no known patient
 *
 * manifest.json records each file's storage key, so a restore puts every file
 * back under its original key. Each hospital has its own folder (BR-02); times
 * are Asia/Bangkok (BR-16).
 */
export interface LayoutPatient {
  hospitalId: string;
  hospitalName: string;
  hospitalDeleted: boolean;
  patientId: string;
  patientHn: string;
  patientDeleted: boolean;
}

export interface LayoutItem {
  key: string;
  kind: 'photo' | 'profile' | 'consent';
  variant: 'original' | 'display' | 'thumbnail';
  id: string;
  hospitalId: string;
  patientId: string;
  itemDeleted: boolean;
  takenAt: Date;
  area: string | null;
  digit: number | null;
  mode: string | null;
  /** photos.file_name, the readable name stored with each photo. */
  fileName: string | null;
}

const UUID =
  '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const PATIENT_KEY = new RegExp(
  `(?:^|/)hospitals/(${UUID})/patients/(${UUID})/`,
);
/** A stored name used as one path segment: letters, digits, '-', '_' and '.' only. */
function safeFileName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^\.+/, '');
  return cleaned || 'photo';
}
const shortId = (id: string) => id.replace(/-/g, '').slice(0, 8);
const shortHash = (value: string) =>
  createHash('sha256').update(value).digest('hex').slice(0, 8);

function splitExtension(name: string): [string, string] {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? [name.slice(0, dot), name.slice(dot + 1)] : [name, ''];
}

/**
 * Folder names by id. Names shared by different ids (two hospitals with one
 * name, or a reused HN) get the short id appended, so records never mix.
 */
function folderNames(
  items: Array<{ id: string; name: string; suffix: string }>,
): Map<string, string> {
  const idsByName = new Map<string, Set<string>>();
  for (const { id, name } of items) {
    idsByName.set(name, (idsByName.get(name) ?? new Set()).add(id));
  }
  const names = new Map<string, string>();
  for (const { id, name, suffix } of items) {
    const shared = (idsByName.get(name)?.size ?? 0) > 1;
    names.set(id, shared ? `${name}_${shortId(suffix)}` : name);
  }
  return names;
}

export class BackupObjectLayout {
  private readonly patientFolders: Map<string, string>;
  private readonly items = new Map<string, LayoutItem>();
  private readonly hns = new Map<string, string>();
  private readonly used = new Set<string>();

  constructor(patients: LayoutPatient[], items: LayoutItem[]) {
    const hospitals = folderNames(
      patients.map((patient) => ({
        id: patient.hospitalId,
        suffix: patient.hospitalId,
        name:
          safePart(patient.hospitalName, 'Hospital') +
          (patient.hospitalDeleted ? '_deleted' : ''),
      })),
    );
    this.patientFolders = folderNames(
      patients.map((patient) => ({
        id: `${patient.hospitalId}/${patient.patientId}`,
        suffix: patient.patientId,
        name: `${hospitals.get(patient.hospitalId)}/${
          safePart(patient.patientHn, 'HN') +
          (patient.patientDeleted ? '_deleted' : '')
        }`,
      })),
    );
    for (const patient of patients) {
      this.hns.set(
        `${patient.hospitalId}/${patient.patientId}`,
        safePart(patient.patientHn, 'HN'),
      );
    }
    for (const item of items) this.items.set(item.key, item);
  }

  /** A unique, safe relative path under objects/ for this storage key. */
  pathFor(key: string): string {
    return this.claim(this.readablePath(key) ?? this.otherPath(key));
  }

  private readablePath(key: string): string | null {
    const item = this.items.get(key);
    const patientKey = item
      ? `${item.hospitalId}/${item.patientId}`
      : (() => {
          const match = PATIENT_KEY.exec(key);
          return match ? `${match[1]}/${match[2]}` : null;
        })();
    const folder = patientKey ? this.patientFolders.get(patientKey) : null;
    const hn = patientKey ? this.hns.get(patientKey) : null;
    if (!folder || !hn) return null;
    const extension = photoExtension(null, key);
    if (!item) {
      // A stored file no record points to: keep it with its patient.
      return `${folder}/${hn}_${this.otherPath(key).slice('_other/'.length)}`;
    }
    let base: string;
    if (item.kind === 'photo' && item.fileName) {
      const [storedBase, storedExtension] = splitExtension(
        safeFileName(item.fileName),
      );
      if (item.variant === 'original') {
        return [
          folder,
          ...(item.itemDeleted ? ['deleted'] : []),
          `${storedBase}.${storedExtension || extension}`,
        ].join('/');
      }
      base = storedBase;
    } else if (item.kind === 'photo' && item.area && item.digit !== null) {
      [base] = splitExtension(
        photoFileName({
          id: item.id,
          patientHn: hn,
          area: item.area,
          digit: item.digit,
          mode: item.mode ?? 'photo',
          takenAt: item.takenAt,
          extension,
        }),
      );
    } else {
      base = [
        hn,
        item.kind === 'consent' ? 'consent-signature' : 'profile',
        formatBangkokFilenameDate(item.takenAt),
        shortId(item.id),
      ].join('_');
    }
    const variant = item.variant === 'original' ? '' : `_${item.variant}`;
    return [
      folder,
      ...(item.itemDeleted ? ['deleted'] : []),
      `${base}${variant}.${extension}`,
    ].join('/');
  }

  /** Files of no known patient go flat into _other/, e.g. consent-signature_3f2a1b9c.png. */
  private otherPath(key: string): string {
    const [base] = splitExtension(key.split('/').at(-1) ?? '');
    const label = new RegExp(`^${UUID}`).test(base)
      ? 'file'
      : safePart(base, 'file');
    return `_other/${label}_${shortHash(key)}.${photoExtension(null, key)}`;
  }

  private claim(path: string): string {
    let candidate = path;
    for (let count = 2; this.used.has(candidate); count += 1) {
      const [base, extension] = splitExtension(path);
      candidate = `${base}_${count}${extension ? `.${extension}` : ''}`;
    }
    this.used.add(candidate);
    return candidate;
  }
}
