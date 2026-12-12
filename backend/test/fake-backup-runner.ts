import { Injectable } from '@nestjs/common';
import {
  backupDumpFileName,
  backupFolderName,
} from '../src/common/backup-folder';
import type {
  BackupExecutionResult,
  BackupRunner,
} from '../src/backup/backup-runner';

@Injectable()
export class FakeBackupRunner implements BackupRunner {
  private nextError: Error | null = null;
  private startedSignal: (() => void) | null = null;
  private releaseSignal: (() => void) | null = null;
  private startedPromise: Promise<void> | null = null;
  private releasePromise: Promise<void> | null = null;

  pauseNextRun(): void {
    this.startedPromise = new Promise((resolve) => {
      this.startedSignal = resolve;
    });
    this.releasePromise = new Promise((resolve) => {
      this.releaseSignal = resolve;
    });
  }

  waitUntilStarted(): Promise<void> {
    return this.startedPromise ?? Promise.resolve();
  }

  releaseRun(): void {
    this.releaseSignal?.();
    this.releaseSignal = null;
  }

  failNextRun(error: Error): void {
    this.nextError = error;
  }

  async run(runId: string, startedAt: Date): Promise<BackupExecutionResult> {
    this.startedSignal?.();
    if (this.releasePromise) await this.releasePromise;
    this.startedSignal = null;
    this.releasePromise = null;
    this.startedPromise = null;
    const error = this.nextError;
    this.nextError = null;
    if (error) throw error;
    const folder = backupFolderName(runId, startedAt);

    return {
      status: 'completed',
      totalSizeBytes: 27n,
      errorSummary: null,
      artifacts: [
        {
          component: 'database',
          status: 'completed',
          storageLocation: `${folder}/${backupDumpFileName(folder)}`,
          sizeBytes: 12n,
          checksum: 'a'.repeat(64),
          errorSummary: null,
        },
        {
          component: 'photo_storage',
          status: 'completed',
          storageLocation: `${folder}/objects`,
          sizeBytes: 15n,
          checksum: 'b'.repeat(64),
          errorSummary: null,
        },
      ],
    };
  }
}
