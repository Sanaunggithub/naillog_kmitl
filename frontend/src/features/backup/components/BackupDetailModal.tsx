"use client";

import type { BackupRunDetail } from "@/features/backup/api/system-backups";
import { BackupDialog } from "@/features/backup/components/BackupDialog";
import { BackupStatusBadge } from "@/features/backup/components/BackupStatusBadge";
import {
  BACKUP_TRIGGER_LABELS,
  BACKUP_TYPE_LABELS,
  backupFolder,
  formatBackupDate,
  formatBytes,
  formatDuration,
} from "@/features/backup/format";

interface BackupDetailModalProps {
  detail: BackupRunDetail | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
}

const COMPONENT_LABELS: Record<string, string> = {
  database: "Database",
  photo_storage: "Photo storage",
};

export default function BackupDetailModal({ detail, loading, error, onRetry, onClose }: BackupDetailModalProps) {
  const folder = detail ? backupFolder(detail.artifacts) : null;
  const facts: [string, string][] = detail
    ? [
        ["Started", formatBackupDate(detail.startedAt)],
        ["Completed", formatBackupDate(detail.completedAt)],
        ["Type", BACKUP_TYPE_LABELS[detail.backupType] ?? detail.backupType],
        ["Trigger", BACKUP_TRIGGER_LABELS[detail.triggerType] ?? detail.triggerType],
        ["Started by", detail.startedBy ?? "System"],
        ["Duration", formatDuration(detail.durationMs)],
        ["Size", formatBytes(detail.sizeBytes)],
        ["Retention", `${detail.retentionClass === "monthly" ? "Monthly" : "Daily"} · expires ${formatBackupDate(detail.expiresAt)}`],
      ]
    : [];

  return (
    <BackupDialog onClose={onClose} title="Backup details" titleId="backup-detail-title" widthClassName="w-[640px]">
      {loading && <p className="mt-5 text-sm" role="status">Loading backup details...</p>}
      {error && (
        <div className="mt-5 text-sm text-red-700" role="alert">
          {error} <button className="underline" onClick={onRetry} type="button">Retry</button>
        </div>
      )}
      {detail && !loading && (
        <>
          <div className="mt-4"><BackupStatusBadge status={detail.status} /></div>
          {detail.errorSummary && <p className="mt-3 text-[12px] text-red-700">{detail.errorSummary}</p>}
          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 max-sm:grid-cols-1">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-[10px] text-[#756d67]">{label}</dt>
                <dd className="mt-[2px] text-[12px] text-[#211b17]">{value}</dd>
              </div>
            ))}
          </dl>
          {folder && (
            <div className="mt-3">
              <p className="text-[10px] text-[#756d67]">Folder</p>
              <p className="mt-[2px] break-all font-mono text-[12px] text-[#211b17]">backups/{folder}</p>
            </div>
          )}
          <h3 className="mt-6 text-[12px] font-semibold text-[#211b17]">Artifacts</h3>
          {detail.artifacts.length === 0 ? (
            <p className="mt-2 text-[12px] text-[#827a74]">No artifacts recorded for this run.</p>
          ) : (
            <div className="mt-2 overflow-x-auto rounded-[11px] border border-[#e5dfdb]">
              <table className="w-full min-w-[520px] border-collapse text-left">
                <thead>
                  <tr className="h-[32px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]">
                    <th className="px-[12px]">Component</th>
                    <th className="px-[12px]">Status</th>
                    <th className="px-[12px]">Size</th>
                    <th className="px-[12px]">Checksum</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.artifacts.map((artifact) => (
                    <tr className="border-b border-[#e5dfdb] align-top last:border-b-0" key={artifact.component}>
                      <td className="px-[12px] py-[9px] text-[11px] text-[#211b17]">
                        {COMPONENT_LABELS[artifact.component] ?? artifact.component}
                        {artifact.errorSummary && <p className="mt-1 text-[10px] text-red-700">{artifact.errorSummary}</p>}
                      </td>
                      <td className="px-[12px] py-[9px]"><BackupStatusBadge status={artifact.status} /></td>
                      <td className="px-[12px] py-[9px] text-[11px] text-[#827a74]">{formatBytes(artifact.sizeBytes)}</td>
                      <td className="max-w-[200px] truncate px-[12px] py-[9px] font-mono text-[10px] text-[#827a74]" title={artifact.checksum ?? undefined}>
                        {artifact.checksum ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </BackupDialog>
  );
}
