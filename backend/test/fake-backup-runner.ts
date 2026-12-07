import { Injectable } from '@nestjs/common';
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

  async run(runId: string): Promise<BackupExecutionResult> {
    this.startedSignal?.();
    if (this.releasePromise) await this.releasePromise;
    this.startedSignal = null;
    this.releasePromise = null;
    this.startedPromise = null;
    const error = this.nextError;
    this.nextError = null;
    if (error) throw error;

    return {
      status: 'completed',
      totalSizeBytes: 27n,
      errorSummary: null,
      artifacts: [
        {
          component: 'database',
          status: 'completed',
          storageLocation: `${runId}/database.dump`,
          sizeBytes: 12n,
          checksum: 'a'.repeat(64),
          errorSummary: null,
        },
        {
          component: 'photo_storage',
          status: 'completed',
          storageLocation: `${runId}/objects`,
          sizeBytes: 15n,
          checksum: 'b'.repeat(64),
          errorSummary: null,
        },
      ],
    };
  }
}
