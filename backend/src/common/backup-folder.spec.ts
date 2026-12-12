import {
  backupDumpFileName,
  backupFolderName,
  backupRunFolder,
  isBackupDumpFileName,
  isBackupFolderForRun,
} from './backup-folder';

const RUN_ID = 'B56F4669-3d18-4c85-b77e-24cc197dfc7d';

describe('backup folder names', () => {
  it('uses the Bangkok start time and the short run ID', () => {
    // 14:28:36 UTC is 21:28:36 in Bangkok (UTC+7).
    expect(backupFolderName(RUN_ID, new Date('2026-12-12T14:28:36Z'))).toBe(
      '2026-12-12_21-28-36_b56f4669',
    );
    // Crosses midnight and the year in Bangkok; hours use 00, not 24.
    expect(backupFolderName(RUN_ID, new Date('2026-12-31T17:00:05Z'))).toBe(
      '2027-01-01_00-00-05_b56f4669',
    );
  });

  it('sorts by time as text', () => {
    const names = [
      '2026-12-12T14:28:36Z',
      '2026-02-01T00:00:00Z',
      '2026-12-02T09:00:00Z',
    ].map((time) => backupFolderName(RUN_ID, new Date(time)));
    expect([...names].sort()).toEqual([names[1], names[2], names[0]]);
  });

  it('rejects invalid input', () => {
    expect(() => backupFolderName('not-a-run', new Date())).toThrow();
    expect(() => backupFolderName(RUN_ID, new Date('nope'))).toThrow();
  });

  it("recognises the run's own folder, old and new", () => {
    expect(isBackupFolderForRun(RUN_ID.toLowerCase(), RUN_ID)).toBe(true);
    expect(isBackupFolderForRun('2026-12-12_21-28-36_b56f4669', RUN_ID)).toBe(
      true,
    );
    expect(isBackupFolderForRun('2026-12-12_21-28-36_aaaaaaaa', RUN_ID)).toBe(
      false,
    );
    expect(
      isBackupFolderForRun('../2026-12-12_21-28-36_b56f4669', RUN_ID),
    ).toBe(false);
  });

  it('reads the folder from stored artifact locations', () => {
    const folder = '2026-12-12_21-28-36_b56f4669';
    expect(
      backupRunFolder(RUN_ID, [`${folder}/database.dump`, `${folder}/objects`]),
    ).toBe(folder);
    expect(backupRunFolder(RUN_ID, [`${RUN_ID}/database.dump`, null])).toBe(
      RUN_ID,
    );
  });

  it('refuses unsafe or mismatched locations', () => {
    const folder = '2026-12-12_21-28-36_b56f4669';
    for (const locations of [
      [],
      [`${folder}/database.dump`, `2026-12-13_00-00-00_b56f4669/objects`],
      [`${folder}/../x`],
      [`/${folder}/database.dump`],
      [`.incomplete/${folder}/database.dump`],
      [folder],
      ['2026-12-12_21-28-36_aaaaaaaa/database.dump'],
    ]) {
      expect(() => backupRunFolder(RUN_ID, locations)).toThrow();
    }
  });

  it('names the database dump after its folder', () => {
    const folder = '2026-12-12_21-28-36_b56f4669';
    expect(backupDumpFileName(folder)).toBe(
      'naillog-db_2026-12-12_21-28-36_b56f4669.dump',
    );
    expect(() => backupDumpFileName(RUN_ID)).toThrow();
    expect(() => backupDumpFileName('../x')).toThrow();
  });

  it('accepts only the dump name that belongs to the folder, or the old name', () => {
    const folder = '2026-12-12_21-28-36_b56f4669';
    expect(isBackupDumpFileName(backupDumpFileName(folder), folder)).toBe(true);
    expect(isBackupDumpFileName('database.dump', folder)).toBe(true);
    expect(isBackupDumpFileName('database.dump', RUN_ID)).toBe(true);
    expect(
      isBackupDumpFileName(
        'naillog-db_2026-12-13_00-00-00_b56f4669.dump',
        folder,
      ),
    ).toBe(false);
    expect(isBackupDumpFileName('../database.dump', folder)).toBe(false);
    expect(isBackupDumpFileName(`naillog-db_${RUN_ID}.dump`, RUN_ID)).toBe(
      false,
    );
  });
});
