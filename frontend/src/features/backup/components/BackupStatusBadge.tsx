import { BACKUP_STATUS_STYLES } from "@/features/backup/format";

export function BackupStatusBadge({ status }: { status: string }) {
  const style = BACKUP_STATUS_STYLES[status] ?? { label: status, className: "bg-[#f1ede9] text-[#625b56]" };
  return (
    <span className={`whitespace-nowrap rounded-full px-[9px] py-[3px] text-[9px] font-semibold ${style.className}`}>
      {style.label}
    </span>
  );
}
