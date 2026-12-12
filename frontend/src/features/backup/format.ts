import type { BackupRun } from "@/features/backup/api/system-backups";

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Bangkok",
});

export function formatBackupDate(value: string | null): string {
  return value ? dateFormatter.format(new Date(value)) : "—";
}

/** Formats a decimal byte string; BigInt keeps very large sizes exact. */
export function formatBytes(value: string | null): string {
  if (value === null || !/^\d+$/.test(value)) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = Number(BigInt(value));
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? size : size.toFixed(1)} ${units[unit]}`;
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export const BACKUP_TYPE_LABELS: Record<BackupRun["backupType"], string> = {
  full: "Full",
  database: "Database",
  photo_storage: "Photo storage",
};

export const BACKUP_TRIGGER_LABELS: Record<BackupRun["triggerType"], string> = {
  scheduled: "Scheduled",
  on_demand: "On demand",
};

export const BACKUP_STATUS_STYLES: Record<string, { label: string; className: string }> = {
  queued: { label: "Queued", className: "bg-[#f1ede9] text-[#625b56]" },
  running: { label: "Running", className: "bg-[#e6effd] text-[#3977b8]" },
  pending: { label: "Pending", className: "bg-[#f1ede9] text-[#625b56]" },
  completed: { label: "Completed", className: "bg-[#e3f4e4] text-[#278044]" },
  failed: { label: "Failed", className: "bg-[#ffe8e6] text-[#c4342b]" },
  partially_failed: { label: "Partially failed", className: "bg-[#fff1dc] text-[#a35a00]" },
  cancelled: { label: "Cancelled", className: "bg-[#f1ede9] text-[#625b56]" },
};

export function isBackupActive(run: BackupRun): boolean {
  return run.status === "queued" || run.status === "running";
}

/**
 * The run's folder inside the backups directory, from its artifact locations:
 * "2026-12-12_21-28-36_b56f4669" (older runs: the run ID), or ".incomplete/<folder>"
 * when only part of the backup succeeded. Null when nothing was written.
 */
export function backupFolder(artifacts: { storageLocation: string | null }[]): string | null {
  for (const { storageLocation } of artifacts) {
    if (!storageLocation) continue;
    const parts = storageLocation.split("/");
    const depth = parts[0] === ".incomplete" ? 2 : 1;
    if (parts.length > depth) return parts.slice(0, depth).join("/");
  }
  return null;
}
