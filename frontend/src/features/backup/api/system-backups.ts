import { apiGet, apiPost, apiPut } from "@/lib/api-client";

// Contracts mirror backend/src/backup/backup.docs.ts (FR-SAB-01..05).
export type BackupType = "full" | "database" | "photo_storage";
export type BackupTrigger = "scheduled" | "on_demand";
export type BackupRetentionClass = "daily" | "monthly";
export type BackupStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "partially_failed"
  | "cancelled";

export interface BackupRun {
  id: string;
  startedAt: string | null;
  completedAt: string | null;
  backupType: BackupType;
  triggerType: BackupTrigger;
  retentionClass: BackupRetentionClass;
  expiresAt: string | null;
  /** Byte count as a decimal string. */
  sizeBytes: string | null;
  status: BackupStatus;
  startedBy: string | null;
  durationMs: number | null;
  errorSummary: string | null;
}

export interface BackupRunList {
  items: BackupRun[];
  nextCursor: string | null;
}

export interface BackupArtifact {
  component: "database" | "photo_storage";
  status: "pending" | "running" | "completed" | "failed";
  sizeBytes: string | null;
  checksum: string | null;
  storageLocation: string | null;
  errorSummary: string | null;
}

export interface BackupRunDetail extends BackupRun {
  artifacts: BackupArtifact[];
}

export interface BackupRetentionPolicies {
  daily: { keepCount: number; enabled: boolean };
  monthly: { keepCount: number; enabled: boolean };
}

export interface BackupRetentionInput {
  daily: number;
  monthly: number;
}

const BASE = "/system-admin/backups";

/** Backup runs shown per page on the Backups page. */
export const BACKUP_PAGE_SIZE = 10;

export function listBackupRuns(
  cursor?: string,
  limit = BACKUP_PAGE_SIZE,
): Promise<BackupRunList> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (cursor) query.set("cursor", cursor);
  return apiGet<BackupRunList>(`${BASE}?${query}`);
}

export function getBackupRun(id: string): Promise<BackupRunDetail> {
  return apiGet<BackupRunDetail>(`${BASE}/${encodeURIComponent(id)}`);
}

export function startBackup(): Promise<{ id: string; status: "queued" }> {
  return apiPost(BASE, {});
}

export function getBackupRetention(): Promise<BackupRetentionPolicies> {
  return apiGet<BackupRetentionPolicies>(`${BASE}/retention`);
}

export function updateBackupRetention(
  input: BackupRetentionInput,
): Promise<BackupRetentionPolicies> {
  return apiPut<BackupRetentionPolicies>(`${BASE}/retention`, input);
}
