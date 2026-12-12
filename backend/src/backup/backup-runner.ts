export const BACKUP_RUNNER = Symbol('BACKUP_RUNNER');

export type BackupComponent = 'database' | 'photo_storage';
export type BackupArtifactStatus = 'completed' | 'failed';
export type BackupRunStatus = 'completed' | 'failed' | 'partially_failed';

export interface BackupArtifactResult {
  component: BackupComponent;
  status: BackupArtifactStatus;
  storageLocation: string | null;
  sizeBytes: bigint | null;
  checksum: string | null;
  errorSummary: string | null;
}

export interface BackupExecutionResult {
  status: BackupRunStatus;
  artifacts: BackupArtifactResult[];
  totalSizeBytes: bigint;
  errorSummary: string | null;
}

export interface BackupRunner {
  /** startedAt names the run's folder, e.g. 2026-12-12_21-28-36_b56f4669. */
  run(runId: string, startedAt: Date): Promise<BackupExecutionResult>;
}
