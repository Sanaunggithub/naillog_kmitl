/**
 * Backup run folders are named after the run's start time in Asia/Bangkok (BR-16) plus
 * the first 8 characters of the run ID, e.g. 2026-12-12_21-28-36_b56f4669. The name sorts
 * by date, is readable, avoids ":" (unsafe on Windows/macOS), and stays unique and linked
 * to the run shown on the Backups page. Runs made before this change use the full run ID
 * as their folder name; both kinds stay valid because the folder is read from the
 * artifact locations stored in the database.
 */

const RUN_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMESTAMPED_FOLDER_PATTERN =
  /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_[0-9a-f]{8}$/;
const BACKUP_TIME_ZONE = 'Asia/Bangkok';

export function isBackupRunId(value: string): boolean {
  return RUN_ID_PATTERN.test(value);
}

function shortRunId(runId: string): string {
  if (!isBackupRunId(runId)) throw new Error('Invalid backup run ID.');
  return runId.slice(0, 8).toLowerCase();
}

/** "2026-12-12_21-28-36_b56f4669" for a run started at 2026-12-12 21:28:36 Bangkok time. */
export function backupFolderName(runId: string, startedAt: Date): string {
  if (Number.isNaN(startedAt.getTime())) {
    throw new Error('Invalid backup start time.');
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: BACKUP_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(startedAt)
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}_${parts.hour}-${parts.minute}-${parts.second}_${shortRunId(runId)}`;
}

const LEGACY_DUMP_FILE = 'database.dump';

/**
 * The database dump is named after its folder, e.g.
 * naillog-db_2026-12-12_21-28-36_b56f4669.dump, so a copy taken out of the folder still
 * says what it is and which backup it came from. Older backups use "database.dump".
 */
export function backupDumpFileName(folder: string): string {
  if (!TIMESTAMPED_FOLDER_PATTERN.test(folder)) {
    throw new Error('Invalid backup folder name.');
  }
  return `naillog-db_${folder}.dump`;
}

/** True for the dump file name that belongs in this folder (or the legacy name). */
export function isBackupDumpFileName(
  fileName: string,
  folder: string,
): boolean {
  if (fileName === LEGACY_DUMP_FILE) return true;
  return (
    TIMESTAMPED_FOLDER_PATTERN.test(folder) &&
    fileName === backupDumpFileName(folder)
  );
}

/** True for the run's own folder: its legacy run-ID name or a timestamped name ending in its ID. */
export function isBackupFolderForRun(folder: string, runId: string): boolean {
  if (!isBackupRunId(runId)) return false;
  if (folder.toLowerCase() === runId.toLowerCase()) return true;
  return (
    TIMESTAMPED_FOLDER_PATTERN.test(folder) &&
    folder.endsWith(`_${shortRunId(runId)}`)
  );
}

/**
 * The completed run's folder, taken from its stored artifact locations
 * ("<folder>/database.dump", "<folder>/objects"). Throws unless every location is a
 * safe relative path inside one folder that belongs to this run.
 */
export function backupRunFolder(
  runId: string,
  locations: Array<string | null>,
): string {
  const folders = new Set<string>();
  for (const location of locations) {
    if (location === null) continue;
    const segments = location.split('/');
    if (
      location.startsWith('/') ||
      location.includes('\\') ||
      segments.length < 2 ||
      segments.some((part) => !part || part === '.' || part === '..')
    ) {
      throw new Error('Invalid backup artifact location.');
    }
    folders.add(segments[0]);
  }
  const [folder] = [...folders];
  if (folders.size !== 1 || !isBackupFolderForRun(folder, runId)) {
    throw new Error('Backup artifacts are not in this run’s folder.');
  }
  return folder;
}
